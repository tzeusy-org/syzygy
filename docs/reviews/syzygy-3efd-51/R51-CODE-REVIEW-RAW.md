# Review: syzygy-3efd.51 reading depth code (PR #1083)
Verdict: CONFIRM WITH EXCEPTIONS
Reviewed commit: f6f8bbad73abbab5313454e1cbdf25a9a10322fd
Reviewer: fresh-context general-purpose agent, 2026-11-29

Scope: `git diff 5e9cc56725fee1348f9230fb82c8f095bf487e7c f6f8bbad7` (26 files), against `openspec/changes/dossier-reading-depth/` (SEMANTIC-DELTA.md, proposed spec), tag `polaris-dossier-reading-depth-v2.65` = 5c1d0e8c1. Worktree `/home/orca/.tmp/review-51code`, `npm ci` first.

## What was checked and held

- [Observed] `npm run check` at f6f8bbad7: 261 files, 6152 passed, 1 skipped, exit 0.
- [Observed] Targeted run with Chromium 1223 (`dossier-depth.test.ts`, `depth.browser.test.ts`, `reading-depth.test.ts`, `reading-ledger.test.ts`): 4 files, 39 tests passed. The browser test ran; it was not skipped.
- [Observed] Schema v21 (`draft-schema.ts:106-110,151-155`). It is listed in `LOCAL_DRAFT_SCHEMA_VERSIONS`. `hasHtmlFigureForm` includes v21, and `hasDepthForm` is v21 only. `render.ts:1273` sets `readingDepth` only from `hasDepthForm(schemaVersion)`, so the feature is off unless that check passes.
- [Observed] Placement (`dossier-site.ts:1404-1421`):
  - the first own block (k === 0) is depth 1, other own blocks are depth 2, figures are depth 2, and subsection blocks are depth 3;
  - headings, the subsection element, its h3 and answer, the deep-dive links, the callout, the contents list, not-produced sections and deep-dive pages are never wrapped.
- [Observed] Promotion applies to markup containing `data-epistemic="unknown"` or to a non-produced figure's notice. The renderer's text goes through `escapeHtml` (which escapes `"`), so agent prose cannot fake the attribute. The following render paths do carry the attribute, so they are promoted:
  - an Unknown block, or one with an Unknown child (`claim`, line 561);
  - a withheld item and a block that is unsupported or matched by the secret detector (render.ts:895-901 marks these `unknown`);
  - a withheld code excerpt (line 737);
  - table cells (through `paragraph`);
  - graph-node and HTML-figure list items (lines 1010, 1222, through `claim`);
  - derived edges (line 1041);
  - a base notice (dossier-base.ts:78-79).

  Exceptions are in findings 3 to 5.
- [Observed] Rules and literals:
  - the `DEPTH_CSS` bytes equal the spec's rules (the test's `RULES` literal was compared to the spec text by script and is asserted once on the page);
  - `DEPTH_PARAGRAPH` equals the spec's quoted brief paragraph byte for byte (script);
  - the switch and state sentences sit right after the `evidence-view` span, inside `<main id="content">`;
  - the counts are b1 = b[1]+b[2], f1 = f[1]+f[2], b2 = b[2], f2 = f[2], with the singular "1 block" / "1 figure";
  - `@media print` shows every depth and hides the state sentences;
  - no script and no element is removed (the browser test checks the element count and `document.scripts.length`).
- [Observed] Ledger:
  - `depths` comes right after `readingMinutes` and only for v21 (`reading-ledger.ts:90-95`);
  - the counts are cumulative, and the three depths sum to `containerProseWords` (same `proseWords` per unit);
  - `compareLedgers` drops `depths`, and `storedLedger` ignores it;
  - the format is unchanged.
- [Observed] Brief is v29. The six "v21 as unknown version" tests now use v22 (check, code-marks, html-figures, system-model, view-level, walk).
- [Observed] The provider golden is unchanged:
  - `git diff --quiet origin/main HEAD -- dossier-render-provider-golden.test.ts` reports no change;
  - `dossier-render-provider-golden.json` is not in the diff.
- [Observed] Conformance expected values in `dossier-depth.test.ts`, `depth.browser.test.ts` and `reading-ledger.test.ts` are literals. No expected value is imported from the module under test.
- [Observed] No new fragment target sits inside a `<details>`. The new targets are `#depth-1` and `#depth-2`, as spans in the reading-legend `<aside>`. The wrappers are plain `div`s.
- [Observed] Rule-6 spot mutations (my own, run against the three depth test files, file restored afterwards, tree clean):
  - M2: state sentence 2 never shown. Killed (5 tests).
  - M3: promotion reads only the outer element. Killed (2 tests).
  - M1 and M4 survived; see findings 1 and 2.
- [Observed] Mutation records:
  - r1 ran at cf17b21eb and killed 47 of 49. r2 ran at fc575010c and killed 47 of 48, with 1 recorded as equivalent. Every kill fails on an AssertionError.
  - Every r2 `old` fragment occurs exactly once at f6f8bbad7.
  - The r2 subject digests differ at HEAD for `dossier-site.ts` and `render.ts`. `git diff fc575010 60309e78e` touches only the evidence JSON, and the remaining delta to HEAD is the main merge's salience lines (2.80), which are unrelated to depth.
  - The equivalence claim for `site-switch-after-legend` holds: `READING_LEGEND` holds `<span id="evidence-view"></span><ul>`, and that `<ul>` is its first.

## Findings

1. **Note.** `dossier-site.ts:1418`. The SHALL "A block that version 2.26 renders in the page's worth-knowing callout rather than in its section is not wrapped" is pinned by no test.
   - [Observed] My mutant M4 (`worthKnowingIds.has(b.id) ? depthOf('blocks', 1, '') : …`) survived all three depth test files.
   - [Inferred] It also survives the whole suite: no other renderer test sets `readingDepth`, per a grep of `readingDepth|depthInput|local-draft-v21` across `*.test.ts`.
   - Related, and conforming: k counts the drafted paragraphs, so a section whose first paragraph moves into the callout has no block at depth 1 by place. The ledger agrees, because the same block is counted once at depth 1.
   - Repair: add a `worthKnowing` block (as the first paragraph) to `depthInput`. Assert that it sits in no wrapper, that the second block sits at depth 2, and that the counts are unchanged.

2. **Note.** `dossier-site.ts:1413`. Promoting a notice is tested only for `disposition.kind === 'omitted'`.
   - [Observed] My mutant M1 (`!== 'produced'` changed to `=== 'omitted'`) survived. An `unresolved` figure's `<aside class="unresolved-asset">` carries no `data-epistemic`, so after that change it would stay at depth 2, hidden at 30 seconds.
   - The case of a figure homed on a deep dive that has no page (shown in the section, line 1412) is also not exercised.
   - Repair: add an `unresolved` figure and a figure homed on a deep dive with no page to the `promoted` fixture, with literal depths.

3. **Note (spec-literal conforming; possible gap in intent).** `dossier-site.ts:1011` (also 1126 for containment) and `diagram-layout.ts:565`.
   - [Inferred, from reading the code, not run] Take a schema-v12+ model element shared by several views. In every figure after its first, its list item is `<li>label, as shown in <a…></li>`, with no `data-epistemic`, and its SVG box is `<g class="node unknown">`, also with no `data-epistemic`.
   - So a later figure that draws an Unknown shared element, and has no other Unknown, holds no element carrying `data-epistemic="unknown"`. It stays at depth 2, even though its tally reads "1 unknown" and the box is drawn as Unknown.
   - Under the operative rule ("holds an element carrying `data-epistemic="unknown"`") this is correct, because the claim renders once, in its first figure, and is promoted there. It still differs from the spec's own example, "a figure with one Unknown node", and from the brief's "A … figure that holds anything Unknown shows at 30 seconds".
   - Repair: either also promote on the figure's own Unknown marks (`class="node unknown"`, `class="edge unknown"`, or a non-zero `unknown` in its tally), or have the spec state this case. Add a fixture either way.

4. **Note (spec-literal conforming).** `dossier-site.ts:597`. A glossary term's pop-up carries `data-epistemic="${term.marking}"`.
   - [Inferred] An Inferred block that holds the page's first use of a term whose entry is Unknown is promoted to depth 1. A later block using the same term is not, because `termsShown` limits the pop-up to the first use, so promotion depends on block order.
   - This matches "holds an element carrying `data-epistemic="unknown"`" literally. It is likely not what "Only Unknowns move" meant by the block's own content.
   - Repair: decide and record. Either leave `.term-pop` out of the promotion test, or state in the design that a term's Unknown promotes its first-use block. Pin the choice with a test.

5. **Note (spec-literal conforming).** `render.ts:896` with `dossier-site.ts:656-660`. A `non-normative` block that a secret detector matches renders Syzygy's withheld sentence but keeps the marking `non-normative`, with no `data-epistemic`.
   - [Inferred] It therefore stays at its place's depth (2 or 3).
   - The spec promotes a block "that the render marks Unknown because … a secret detector matches it". This one is not marked Unknown, so the code conforms. The brief, though, tells authors "so does anything Syzygy withholds".
   - Repair: either promote on `secretMatched` as well, or narrow the brief's wording in a later version. Low impact.

6. **Note.** `depth.browser.test.ts:75-76`. The spec's "the set of elements displayed at each depth includes the set displayed at the one before and holds at least one more" is checked only by comparing displayed-element counts (`toBeLessThan`), not by inclusion. The PR body says "strict supersets".
   - [Observed] Wrapper-level displayed states are also asserted, and they imply inclusion for the wrappers in this fixture.
   - Repair: collect the indexes of displayed `main *` elements per state and assert that each set includes the one before.

7. **Note.** `docs/evidence/syzygy-3efd-51/reading-depth-mutation-r2-2026-11-29.json`. The record is valid for `fc575010c`, not for the reviewed head (rule 7/11). The subject digests of `dossier-site.ts` and `render.ts` no longer match at f6f8bbad7.
   - [Observed] The only delta is the main merge's salience lines, and every r2 fragment still occurs once, so the record still describes the depth code.
   - Repair: none needed. Optionally, the PR body could say the digests moved only by the merge of main.

## Summary

No blocking finding. The code does what 2.65 states for:
- the schema opt-in, placement, promotion through `data-epistemic="unknown"`, the switch, its rules and counts, print, the ledger `depths`, brief v29 and the v22 test moves;
- keeping the provider golden unchanged.

Seven notes:
- two are test gaps, where my mutants survived (the worth-knowing exclusion; promoting a non-`omitted` notice);
- three are render paths that match the literal promotion rule but may differ from its intent (a shared Unknown element in a later figure; glossary term pop-ups; secret-matched non-normative blocks);
- one is the superset assertion done by counts;
- one is the mutation record's commit binding.
