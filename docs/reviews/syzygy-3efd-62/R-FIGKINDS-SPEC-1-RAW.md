# Review: syzygy-3efd.62 HTML figure kinds spec (REQ-034 2.62)
Verdict: REVISE
Reviewed commit: 4661def6549237e3a1eb6b7b4c6dc21562e66572
Reviewer: fresh-context general-purpose agent, 2026-11-29

Subject: `openspec/changes/dossier-html-figure-kinds/` at 4661def65 (install commit 07ebfad32), spec sha256 `9cb4acd816d9f350b08d826b6091e55c00697be85a6677e87eeb132a5c012908`, predecessor (2.59, `dossier-hero-poles`) sha256 `2b94624f82b6f7b188110d38c55499f98434bc405c93d52288103a808409d0a5`. Below, "spec" means `openspec/changes/dossier-html-figure-kinds/proposed/polaris-generation/spec.md` at that commit. Main code was read at the same tree: `packages/polaris-dossier/src/{draft-schema,check-derive,figure-fit,render,containment}.ts` and `apps/three-surface-poc/src/polaris-generation/dossier-site.ts`.

## Mechanical checks (run in a detached worktree at 4661def65)

- [Observed] `python3 scripts/check_spec_reconciliation.py --check`: "7 of 7 predicates without FAIL; PASS", exit 0 (R6 WARN, report only, two stale behaviour-contract pins that predate this change).
- [Observed] `python3 scripts/check_governance.py`: "22 OK, 17 WARN, 0 FAIL (39 checks)", exit 0.
- [Observed] `python3 scripts/check_docs_review_campaign_partition.py --check`: "partition PASS: denominator=1099; assigned=1099; ... unmatched=0; overlaps=0", exit 0.
- [Observed] `html_figure_kinds_build_spec.py . <scratch>` wrote a file `cmp`-identical to the spec. `html_figure_kinds_delta.py .` rewrote `SEMANTIC-DELTA.md` and `git status --short` was empty afterwards, so the delta reproduces byte for byte.
- [Observed] Census, two methods: `count_polaris_effective_scenarios.py` prints "TOTAL: 39 requirements, 688 scenarios", which matches the PROJECT-STATUS assertion. Separately, `^#### Scenario:` counts are 357 in the 2.59 spec and 364 in this one (+7), and 681 + 7 = 688.
- [Observed] Additions only: a `difflib` opcode pass of predecessor against successor gives two `replace` ops (line 1, the title; line 3, the preamble) and two `insert` ops: 10 lines at predecessor line 354 (the five paragraphs) and 42 at line 2475 (the seven scenarios). 2470 of 2470 predecessor lines are carried. `GOVERNING-DEPENDENCIES.json` is `cmp`-identical to 2.59's.
- [Observed] Wiring: `HFIG_SUBJECTS` pins the spec digest above. `hfig_binding` binds over `hpole_binding`. The spec at 07ebfad32 hashes to the pinned digest, and 07ebfad32 is an ancestor of HEAD. The A-354 row has seven cells and gives the tag `polaris-dossier-html-figure-kinds-v2.62`. The index row and the status paragraph match the checker's prefixes.
- [Observed] Version freedom: I swept all 468 `refs/remotes/origin/*` refs over `openspec .syzygy/governance/decisions packages apps` with `git grep -F` for `Candidate version 2.62`, `| A-354 |`, `polaris-dossier-local-draft-v20` and `polaris-dossier-brief-v28`, and listed the origin tags.
  - No tag contains `html-figure` or `v2.62`.
  - The subject branch has 3 hits.
  - `agent/syzygy-3efd.61` has 5 hits, all in tests that use `polaris-dossier-local-draft-v20` as an unsupported-schema sentinel (see finding 10).
  - No other ref has a hit.
  - So 2.62, A-354, schema v20 and brief v28 are free as definitions.

## Findings

1. **Blocking.** spec:2497. The matrix scenario's tally is wrong.
   - Problem: The tally reads `2 columns, 1 row and 2 cells, as marked: 0 observed, 6 inferred, 0 unknown.`. The paragraph at spec:360 counts the tally "over its elements, each once". The fixture has 2 columns (`SQLite`, `Postgres`), 1 row (`Concurrent writers`) and 2 cells (`One`, `Many`), all Inferred: 5 elements. [Observed] A test written to this literal fails against a renderer that follows the paragraph, and passes only against one that miscounts.
   - Repair: `0 observed, 5 inferred, 0 unknown.`, then regenerate the delta.

2. **Blocking.** spec:356 (the `timeline` sentence and "An event's `when` is part of its claim"). `when` is placed under a rule that contradicts its role.
   - Problem: `when` is declared "a short label ... under every rule for an element's short label". The short-label paragraph ([Observed] the one beginning "An element's short labels (a table caption, ...") says such a label is "presentation", "SHALL state no fact about the subject" and "carries no epistemic label of its own". The same 2.62 paragraph then makes `when` "part of its claim", judged by the fidelity review. Its own examples (`2024-03`, `v2.0`) are facts about the subject that the event's citations must support. [Inferred] The draft means to borrow only the 120-code-point bound and the citation, quotation and markup findings. As written, it also imports "states no fact", so an implementer or reviewer cannot tell whether a dated `when` is lawful.
   - Repair: Replace "under every rule for an element's short label" with words like these: "plain text of at most 120 Unicode code points, carrying no citation, quotation or markup, with the findings an element's short label draws for those faults at the event's path followed by `.when`; unlike a short label, it states a fact, which is part of the event's claim and which the event's citations must support".

3. **Blocking.** spec:360 (the `figureStructures` sentence: "SHALL be carried for a render holding at least one figure of the seven kinds that have entries and only then"). The sentence names a closed set that main already exceeds.
   - Problem: "Seven kinds" can only mean sequence, swimlane and containment plus the four. [Observed] Main also gives graph views with a base a `figureStructures` entry:
     - `dossier-site.ts:1028`, a drawn base, with `nodes`/`edges` provenance and `base`;
     - `dossier-site.ts:955`, an undrawn base.
     The spec's 2.35 text also requires "in the view's figure entry, a member `base`". Read literally, "and only then" forbids `figureStructures` in a render whose only entry-bearing figure is a based graph view. That contradicts 2.35. It also contradicts this change's own spec:364: a v20 draft with none of the four "SHALL be checked and rendered exactly as the same draft in schema v19".
   - Repair: State the condition additively, for example: "SHALL be carried wherever version 2.59 carries it, and also for a render holding at least one figure of the four kinds". Drop the count.

4. **Blocking.** spec:2499–2503 (scenario "HTML figures reflow with no sideways scroll"), together with spec:360 ("Figure fit ... such a figure fits at 1440 and at 390 and has no entry"; "That an HTML form fits is a property of its construction"). The only falsifier of the fit claim does not test the hard case.
   - Problem: Figure fit is defined never to report the four kinds. So the browser scroll check in this scenario is the only test that can falsify "no form scrolls sideways at any width of its box". Its fixture is the two earlier scenarios: short, spaced labels, a two-column matrix and a two-event timeline. That fixture exercises none of the cases where the construction could fail:
     - a long unbroken label or `when` (120 code points, no spaces) at 390 px;
     - a record of many fields in the flex-wrap form, where a flex item's min-content width matters;
     - a five-column matrix at the 480 px boundary under `table-layout: fixed`;
     - the clipped head row in the narrow form. If it is clipped by `position: absolute` without a 1 px box, it can widen the page's scrollable overflow.
     [Inferred] `overflow-wrap: anywhere` does make the claim true when built as described, so the claim is honest. As specified, though, it is untested at its boundary, and a regression would show up nowhere.
   - Repair: Extend the scenario's WHEN with literals:
     - a `record` with 32 fields, one labelled by 120 unbroken letters;
     - a `timeline` event whose `when` is 120 unbroken letters;
     - a five-column, 20-row `matrix`, measured at 1440 and 390 and with its box at 480 and 479 px.
     The THEN stays the same: scroll width at most client width for each `figure-html` box and for the document.

5. **Note.** AGENT-ADOPTIONS.md:148 (A-354, revert cell). The recorded revert command fails at its second step.
   - Problem: The cell reads `git revert 07ebfad32...`, then `git rm -r openspec/changes/dossier-html-figure-kinds docs/evidence/syzygy-3efd-62`. 07ebfad32 itself added both directories, so the revert already deletes them. [Observed] In the worktree, `git revert --no-commit 07ebfad32` exited 0, and the `git rm -r` that followed failed with "fatal: pathspec 'openspec/changes/dossier-html-figure-kinds' did not match any files" (exit 128). I then reset the worktree. The pattern was copied from A-353, where it fits because that row names a rebuild commit, not the commit that added the directories. The command also leaves 4661def65's status and index lines. The package README's rollback step 3 covers those, but the row does not say so.
   - Repair: Make the cell `git revert 07ebfad32e75a84c25ddbf91a2da15870b4b64dd`, then revert the census, status and index lines the row's own commit adds (README rollback step 3).

6. **Note.** spec:360 (form templates) and spec:2487–2491 (scenario 1). The withheld path has no literal and no scenario; one template is silent on it.
   - Problem: The paragraph says a withheld element's label is replaced, a withheld event's `when` "is not shown" in the form, and its item holds no `timeline-when` span. But the collapsed-list template "an event's item text being `{when}: {label}`" gives no withheld case. [Inferred] spec:356 says `when` is "withheld ... with its label", which covers it, but the one concrete template contradicts that reading. No scenario renders a withheld field, event, column or cell, or an Unknown matrix column inside a cell's `matrix-column` text, so the screening-relevant path has no literal.
   - Repair:
     - Say that a withheld event's list item is the withheld words alone, with no `when`.
     - Add to scenario 1 (or a new one) a timeline event citing only a screened span. Its form item is `<li class="unknown">Withheld item ?</li>` with no `timeline-when`, and its list item omits the `when` literal.

7. **Note.** spec:360 (record and stack forms; design.md:96, "list semantics, the bead's accessibility ask"). The two styled lists may lose their list role.
   - Problem: The record's fields are laid out "left to right, each a box", and the stack's layers as "boxes of the box's full width". [Inferred] Both will be styled with `list-style: none` and flex or block boxes. WebKit/VoiceOver drops the list role from a `<ol>` styled `list-style: none`. That is the same class of problem D5 cites for tables, which the spec answers with explicit ARIA roles.
   - Repair: Give `<ol class="figure-record">`, `figure-stack` and `figure-timeline` `role="list"` in the literal markup, as the matrix carries its roles. Alternatively, require that the list markers stay.

8. **Note.** spec:360 (matrix template) and spec:2495. The matrix table has no accessible name.
   - Problem: `<table class="figure-matrix" role="table">` has no `<caption>`, `aria-label` or `aria-labelledby`. The `<figcaption>` names the `<figure>`, not the table, so table navigation announces an unnamed table. [Observed] For an operator-agent figure, main already gives the caption `id="diagram-title-N"` (`dossier-site.ts:428–430`).
   - Repair: Add `aria-labelledby="diagram-title-<index>"` to the table literal. Also state whether the HTML kinds carry the `figureIds` caption id and the `<div id="diagram-text-N">` list wrapper. Without an SVG there is no `aria-describedby` user, so say whether the wrapper is kept or dropped. The spec is silent today, and the literal markup of scenarios 1 and 2 does not settle it.

9. **Note.** spec:358 (last sentence: "These `field-version` findings follow ... the `field-version` findings version 2.24 reports for `model` and `view`"). The position of these findings is ambiguous.
   - Problem: Versions after 2.24 (2.35 base, 2.40 walk, 2.50 level, 2.54 code marks, 2.59 hero regions) also report `field-version` findings. "Follow 2.24's" can mean immediately after them, before 2.35's, or after them in some unstated place, so the finding order is not determined by the text.
   - Repair: Write "immediately after" or "after every `field-version` finding version 2.59 reports", whichever the code will do, and pin it in the earlier-schema scenario with a v19 draft that also carries a `walk` or hero `regions` field-version.

10. **Note.** design.md:68 (D1, "the highest draft schema defined was v19 (on `agent/syzygy-3efd.61`)"). Existing tests use v20 as their unsupported-schema value.
    - Problem: The statement is true of definitions. [Observed] But `agent/syzygy-3efd.61` uses `polaris-dossier-local-draft-v20` as its unsupported-schema value in five tests:
      - `check.test.ts:2316`, `:2542`;
      - `code-marks.test.ts:341`;
      - `system-model.test.ts:858`;
      - `view-level.test.ts:396`;
      - `walk.test.ts:542`.
      Once v20 is defined, those tests stop testing "unknown schema".
    - Repair: Name these in D1 or D8 and in tasks.md's implementation item: the code branch moves those sentinels to v21.

11. **Note.** spec:360 ("beside the attributes a graph figure on that page carries"). The attribute set is open-ended.
    - Problem: [Observed] A graph figure on a page may carry `data-base-map` and the view attributes (`viewAttrs`, `dossier-site.ts:1130`). The four kinds take no view or base, so "the attributes a graph figure on that page carries" is wider than intended.
    - Repair: "the attributes a sequence figure carries", which are [Observed] `data-visual-provenance` and `id="figure-<id>"`, `dossier-site.ts:1171`.

12. **Note.** spec:2489–2491 and spec:2513–2515 (scenarios 1 and 5). A few expected values are not literals.
    - Problem: Scenario 1 gives the `figureStructures` entries as `<the three identities>` and "the like entries", with no element ids in the WHEN. Scenario 5 names the `figure-kind` findings by path only, with no detail, though the detail is computable (main `check-derive.ts:434–436`, e.g. ``the diagram $.diagrams[0]: a record takes `fields`, not `nodes` `` or with the identity), and calls the walk's finding "the walk finding" without its kind.
    - Repair: Give fixture ids and literal entries. Give at least one `figure-kind` detail literal. Name the walk finding's kind.

13. **Note.** design.md D1 / proposal.md. The neighbouring 2.61 also uses the word "timeline".
    - Problem: [Observed] 2.61 on `agent/syzygy-5dhm.47` is `dossier-changelog-timeline`. It adds a `changelogTimeline` member and a `reference/timeline.html` page to the same REQ-034, built over 2.55. Its spec text has no `timeline` class or figure-kind collision.
    - Repair: [Inferred] Whichever lands second is rebuilt over the other, and readers will meet two different "timeline"s. Add one sentence to D1 or D8 saying the `timeline` figure kind is unrelated to 2.61's changelog timeline, and that no class, member or page name collides.

## Acceptance criteria, as checked

- AC1, buildable and coherent with main.
  - [Observed] The element shape matches main's sequence and swimlane elements (`draft-schema.ts:486–495`, `{id, label, epistemic, citations}`).
  - [Observed] Marks are Inferred or Unknown only, because render's `markOf` (`render.ts:948–949`) gives no Observed outside a base. So `{m}` being `inferred` or `unknown` and the tally's `0 observed` are consistent.
  - [Observed] Withheld labels use `WITHHELD_LABEL`, as `render.ts:1003–1005` does.
  - [Observed] The 2.57 identity-member rule (spec:284) covers the new `id`s without amendment.
  - [Observed] Colour is never the only carrier: border style plus the ` ?` suffix, as the stepper does (`dossier-site.ts:1796–1798`).
  - [Observed] No fragment target is added inside `<details>`: the forms carry no id, and `claim()` emits `data-claim-id` only (`dossier-site.ts:553–556`).
  - Table ARIA: see 7 and 8. Fit claim: see 4. `when`: see 2.
- AC2, bounds, findings and order: mostly precise. See 1, 3, 9 and 12.
- AC3, 2.57, 2.58 and 2.59: stated, and consistent with main's `membersOfKind`-based hero check (`check-derive.ts:755`) and `walk.ts:32`.
- AC4, version freedom: holds (see above; see 10).
- AC5, nothing else moves: holds. Census 688 by two methods; additions only; the row, wiring, routes and tag are consistent; see 5 for the revert command.
- AC6: the three checkers pass, and the build and delta scripts reproduce the spec and the delta.

Counts: 4 blocking, 9 notes.
