# Design — page views (version 2.74)

[Inferred] This is version 2.74 of REQ-polaris-generation-034, for syzygy-3efd.41 (pursuit 2026-11-21 wave 3, Q12 slice 2). It is drafted on `agent/syzygy-3efd.41-spec` over size and coverage 2.70 (`dossier-size-coverage`, row A-366) at `753943173`, and rebuilt over example premise 2.71 (`dossier-example-premise`, row A-369, tag `polaris-dossier-example-premise-v2.71`) once that landed on main at `92d17e615`, then over declarative recognizers 2.72 (`dossier-declarative-recognizers`, row A-370, tag `polaris-dossier-declarative-recognizers-v2.72`) once that landed at `72bd2086c`, then over atlas pages 2.73 (`dossier-atlas-pages`, row A-371, tag `polaris-dossier-atlas-pages-v2.73`) once that landed at `68be24de5`.

## D1. The version label, the predecessor and the numbers

- [Observed] A sweep on 2026-11-30 of main and the 66 `origin/agent/*` branches committed since 2026-11-28 found REQ-034 versions up to 2.70 on main, 2.71 on `agent/syzygy-3efd.55` (`dossier-example-premise`) and 2.72 on `agent/syzygy-3efd.45` (`dossier-declarative-recognizers`). 2.73 is held by the lead for syzygy-3efd.48 and is on no branch yet. So this version takes 2.74.
- [Observed] None of 2.71, 2.72 and 2.73 names a draft schema after v23 or a brief after v31 (a search of each landed spec for `draft-v24` and `brief-v32` finds none), so this version takes schema `polaris-dossier-local-draft-v24` and brief `polaris-dossier-brief-v32`.
- [Observed] Drafted over 2.70; 2.71 landed on main before any review, so it was rebuilt over 2.71 by the build script's four predecessor constants alone, the semantic delta regenerated and the checker and counter rewired after 2.71. 2.72 then landed, also before review, and it was rebuilt over 2.72 the same way. 2.73 then landed, also before review, and it was rebuilt over 2.73 the same way, as 2.70 was rebuilt over 2.69. 2.73 takes no draft schema or brief, so v24 and brief v32 stand.
- [Observed] The adoption row is A-372: the lead reserved A-370 for syzygy-3efd.45 (2.72) and A-371 for syzygy-3efd.48 (2.73), and gave schema v24 and brief v32 to this version, any schema or brief 2.73 needs taking the next ones (lead session, 2026-11-30).
- [Observed] REQ-034 goes from 469 to 480 scenarios over 2.73: nine at the reviewed commit `1e2cc7d74`, and two more added in repair of review R-VIEWS-SPEC-1 (notes 2 and 7). No line of the predecessor is amended in place.

## D2. A published question on every figure (the lead's agent decision)

- [Inferred] The bead's second criterion, "Every rendered figure shows its question", meets version 2.33's falsifier, which names "a plan entry's text reaches a page or a published file" as a regression. Two ways were open:
  - reverse that clause and publish the figure plan's question;
  - leave the plan private and give each figure a published question of its own.
- [Inferred] The team lead chose the second, as an agent decision (lead session, 2026-11-30): the figure plan stays the author's scaffolding and 2.33's clause stands unchanged. It is not the owner's decision.
  - The plan is per place and may name an omission; a figure's question is per figure, and a place may hold several figures or none.
  - The plan was written to be read by check before the prose exists; publishing it would make every plan entry prose a reader judges.
- [Inferred] The member is `question` on every diagram, required in schema v24, a string of 1 to 300 code points not white space alone, the bound a plan entry's question takes. It may repeat the plan's words; nothing links the two.
- [Inferred] It renders inside the `<figcaption>`, after the title, as `<span class="figure-question">`. The caption is the figure's one caption element, and it names the drawing (`aria-labelledby`), so a screen reader hears the question with the title. A separate paragraph after the caption was considered; it would leave the question out of the drawing's name.
- [Inferred] The question is read as the title is: the screen's secret detector withholds a match, and a diagram whose elements are all withheld shows `Withheld item` for both. It is no claim, so it takes no mark or citation, and `machine.json` gains no member, as it holds no caption text today.
- [Inferred] Every other figure on a dossier page gets a fixed question in Syzygy's words (the team lead's agent decision on review finding B1, lead session, 2026-11-30, option (a)). The bead's criterion is "every rendered figure shows its question", and four kinds of figure on an operator-agent page are drawn by Syzygy with no diagram behind them. Each gets one literal of this version, by kind:
  - a code excerpt, verified or not: `What do these lines of the file say?`;
  - the derived figure of the pinned tree: `What does the repository hold at its top level?`;
  - the computed map of top-level directories: `What are the repository's top-level directories?`;
  - the computed map of a place's packages and modules: `Which packages and modules does this place declare?`;
  - the computed map of a CI workflow's jobs: `Which jobs does this workflow run, and what does each need?`.
  - [Observed] These are every `<figcaption>` the operator-agent renderer writes, by a sweep of `figcaption` over the non-test sources of `apps/three-surface-poc/src/polaris-generation/` and `packages/polaris-dossier/src/` on 2026-11-30: four diagram sites, two code-excerpt forms, one derived figure and one map builder with three callers. The one other site, `draft-preview.ts`, is the provider pipeline's draft preview, not a dossier page.
  - [Observed] The provider golden renders none of these figures: a search of `dossier-render-provider-golden.test.ts` and its JSON for `code-excerpt`, `derived-figure`, `computed-map` and `figcaption` finds none. The fixed questions are gated on a v24 draft, which no provider run has, so the golden does not move.
  - Option (b), narrowing the criterion to the agent's diagrams, was set aside because (a) moves no provider byte and needs no author field.
- [Inferred] The criterion holds for a v24 draft alone: a v23 or earlier draft keeps its bytes, so its figures state no question (D6).
- [Inferred] One stylesheet rule, carried only by a page holding such a caption, so that no page of an earlier draft moves a byte (the state figure's per-page rules, version 2.67, are the precedent).

## D3. The page-view table, and the hero left alone

- [Inferred] The table is data with its own identifier, `polaris-dossier-page-views-v1`. The bead says it changes by delta, not by code edit: the spec states every type, kind and word, and a change is a new table version and a change to this requirement. The code holds it as one frozen constant.
- [Inferred] Six types: the bead's five views and `narrative` for every other page.
  - `building-blocks`: `containment`, `boundary` or `dependency`, the kinds that show parts and how they hold or use each other.
  - `runtime`: `flow`, `sequence`, `swimlane`, `state`, `lifecycle` or `state-machine`, the kinds that show what happens over time. The two old names stay graph kinds (version 2.67), so a draft that writes them is read as it writes them.
  - `deployment`: `placement`, the one kind that shows where things run.
  - `workflow`: `sequence` or `swimlane`, the bead's "a sequence or swimlane per workflow". A workflow with a page of its own owes one.
  - `alternatives`: `matrix`, the bead's "a matrix for named alternatives".
  - `narrative`: none. Without it every page would owe a figure, and the readability bar already says a figure must earn its place.
- [Inferred] A page is a section or a deep dive, the place the figure plan (version 2.33) names, never the file it renders in (review note 2). Several sections share a file: `index.html` where the draft has no `poles`, and each Pole's page otherwise. A figure counts only for the section or deep dive its `home` names. A sibling section's figure in the same file, or the overview's, never counts, because the view is the page's own and the author placed it.
- [Inferred] A section that no Pole lists, in a draft carrying `poles`, renders on no page (the reading ledger's unplaced unit). It owes no view, as an unproduced section owes none, so it draws no missing-view finding (the team lead's ruling on note 2).
- [Inferred] Brief v32 names `flow`, `sequence`, `swimlane` and `state` for a runtime page, not `lifecycle` or `state-machine` (review note 9): brief v31 replaced those with `state` (version 2.67). The table still lists both, so a draft that writes them is read as it writes them.
- [Inferred] A page has its view where a produced diagram homed on it is of a listed kind. A figure on another page or the overview does not count, and nor does an omitted or unresolved diagram: its notice is not a view.
- [Inferred] Which type a page is, and whether its view answers what the page asks, are the author's and the reviewer's. A check that guessed a page's type from its prose would be an LLM judgement in the checker.
- [Observed] The overview takes no page type. The bead lists "overview hero" among the views; version 2.20 already requires the hero or a declared omission, with its own findings. The bead's design note asks that "the table and the landing clause do not state it twice", so the table names no overview type and the spec says the hero stays 2.20's.

## D4. The reasoned omission: `viewOmitted`, never published

- [Inferred] A page that owes a view and draws none passes only with `viewOmitted`, the author's reason, 1 to 300 code points. Check also refuses a `viewOmitted` on a page that draws its view or owes none, so the member never says something false about the page.
- [Inferred] Neither `pageType` nor `viewOmitted` is published. Every reader but the findings is handed the draft without them, as version 2.33 hands it a draft without its plan. So changing a page's type, or rewording a reason, moves no published byte.
- [Inferred] Two alternatives were set aside.
  - Rendering the reason on the page. The reason is a statement about the project ("no deployment is declared here"), so on a page it is a claim: it needs a label, citations and its own fidelity entry, as the hero's declared omission has (version 2.20). That is a larger change than this slice, and the lead's ruling keeps scaffolding private; the lead approved this design, with the rendered omission as a deferred alternative (lead session, 2026-11-30). A later version may render it as a claim block.
  - Reusing a diagram's `omitted` disposition, whose notice already renders a reason. That would make the author write a whole figure record, nodes and all, to say there is no figure, and its notice names a diagram identity rather than the page's view.
- [Inferred] Residual: a reader of a runtime page with no runtime view sees no reason for the gap. The check guarantees only that the author gave one.

## D5. The findings and their order

- [Inferred] Each member's shape is this version's own finding, not the schema's: the schema document types the three as strings and requires none of them, and `figure-question` and `page-view` report absence, bounds and an unknown type with literal details. A non-string value stays a `schema` finding and draws none of these. This follows the hero (version 2.20) and the figure plan (2.33), which also report their own shape.
- [Inferred] A page is read against the table only where its `pageType` names a type and its `viewOmitted` is absent or in bounds, and it then draws at most one further finding. So a malformed page gets one finding per malformed member and no guess about its view.
- [Inferred] No guess either where a diagram that may be meant for the page is malformed (review note 7, the team lead's ruling). A page draws no missing-view finding in two cases:
  - a diagram homed on it has a `schema` or `figure-kind` finding at or below its path;
  - any diagram has a finding at or below its `home`, so the page it is meant for cannot be read.
  The malformed diagram's own finding stands alone, and the author is never told to "draw one" when they did. A home finding suspends the missing-view finding on every page, not only the page the author meant. Once the home is repaired, the next revision reads every page again.
- [Inferred] Every bound is counted in code points (review note 5): the details and the brief say "code points", as the bound does, never "characters".
- [Inferred] No finding detail quotes a `question` or a `viewOmitted` (review note 12). The details carry only identities, member names and the table's literals, which the `findings: 'paths'` class of `agent-texts.test.ts` already covers.
- [Inferred] Order: after every earlier finding but the identity screening of version 2.57, which stays last; the questions in diagram order, then the pages, sections before deep dives, a page's `pageType` finding before its `viewOmitted` finding. This is the placement 2.64 and 2.66 used for their own findings.
- [Inferred] The missing-view detail names the type and the kinds its row lists: `section s1: page type building-blocks owes a figure of kind containment, boundary or dependency, produced and homed on it; draw one, or say why it has none in \`viewOmitted\``. A page's identity is a handle, so naming it follows A-347.

## D6. Earlier schemas and the provider mode

- [Inferred] A draft of schema v23 or earlier keeps every finding and byte. The one exception follows 2.33: where such a draft carries one of the three members, a `field-version` finding naming schema v24 stands in place of the `schema` finding for it. These come right after the state figure's `field-version` findings (2.67).
- [Observed] The provider mode is untouched. Its closed draft schema gains no member, and the provider golden (`dossier-render-provider-golden.test.ts`) must not change.

## D7. Bytes

- [Inferred] The code, on `agent/syzygy-3efd.41`, adds:
  - schema v24 and brief v32;
  - the table, as a frozen constant;
  - the `figure-question`, `page-view` and `field-version` findings;
  - the caption span and its one rule.
- [Inferred] Only a v24 draft's bytes move:
  - the issued brief and schema document;
  - its findings;
  - each figure's caption, and its page's one rule.
- [Observed] Moved pins, the stated population (review note 10). The code moves these test pins and no others:
  - five sites that used `polaris-dossier-local-draft-v24` as the schema not yet supported now use v25, with unchanged expectations: `check.test.ts` (two sites, lines 2401 and 2664 at `1e2cc7d74`), `code-marks.test.ts:341`, `system-model.test.ts:858` and `walk.test.ts:599`;
  - the issued version and the schema document's version list, each extended by v24: `brief.test.ts` (brief v32, schema v24 and its golden with the one new paragraph), `draft-schema.test.ts` (the `$id` and two version lists), `check.test.ts` (one version list), `containment-figure.test.ts` and `system-model.test.ts` (brief v32 named);
  - the schema document's diagram forms, which each gain `question`: `html-figures.test.ts` and `state-figures.test.ts` (member lists);
  - `cli.test.ts`, whose list of the package's source files gains `page-views.ts`.
- [Inferred] Pins over earlier-schema drafts must not move. Any that does is a defect, to be shown against this spec's stated population with the recapture rule the lead set for .47.

## Residuals

- [Inferred] A `question` takes no quotation guard (review note 8). Short labels refuse quotation marks (`label-quotation`), but a diagram title does not, and the question sits beside the title in the same caption and is read as the title is. So it follows the title. A question that quotes repository text renders as the author's unverified words with no Inferred mark, as a title does today. A later version may guard both.

- [Inferred] The omission's reason is not shown to readers (D4).
- [Inferred] No rule checks that a page's type fits its content, or that a figure answers its question (D3).
- [Inferred] The table's kinds are a judgement, Inferred until a corpus measure shows how often each type's view is drawn.
- [Observed] A `pageType` or `viewOmitted` on the `hero` draws the `hero` finding at `$.hero`, the same finding any member the hero does not name draws. It is not the `schema` finding the schema paragraph names (review R41-CODE, note 2). The next amendment should word the clause by what happens today.

## Review R-VIEWS-SPEC-1

[Observed] One fresh-context review over `1e2cc7d74`, retained verbatim as `docs/reviews/syzygy-3efd-41/R-VIEWS-SPEC-1-RAW.md`. Verdict: REVISE, with one blocking finding and eleven notes. Rulings are the team lead's agent decisions (lead session, 2026-11-30). Each disposition below says what changed.

- B1, blocking (criterion 2 narrowed without saying so): repaired by option (a). Every figure no diagram backs gets a fixed question, and the criterion is stated to hold for a v24 draft alone (D2; the caption paragraph; the caption scenario; proposal).
- Note 2 (what "page" means): repaired. A page is the section or deep dive, a figure counts only for its own, and an unplaced section owes no view (D3; the table paragraph; the new scenario "A figure counts for its own page alone").
- Note 3 (the scenario never says `run` or `deploy` is produced): repaired in its WHEN.
- Note 4 (the bound scenario's last AND over-claims): repaired. The AND now names a produced `runtime` section with no diagram for the `viewOmitted` case.
- Note 5 (characters against code points): repaired. Every detail and the brief say code points, and the schema paragraph says what is counted (D5).
- Note 6 (where the document admits the members): repaired. The schema paragraph names the diagram forms and the section and deep dive objects, and says what a member elsewhere yields.
- Note 7 (a missing-view finding piled on a malformed diagram): repaired by the lead's ruling, with no missing-view finding where a diagram meant for the page may be malformed (D5; the findings paragraph; the new scenario "A malformed diagram is never answered with a guess about its page").
- Note 8 (no quotation guard on `question`): recorded as a residual beside the diagram title, which follows the precedent (Residuals).
- Note 9 (the brief re-asks for `lifecycle` and `state-machine`): repaired. The brief names `state` and the table keeps the old names for old drafts (D3).
- Note 10 (the five v24 test sites): repaired. D7 names them, with every other moved pin.
- Note 11 (the delta quotes two insertion sites as one block): repaired. `page_views_delta.py` writes each site with the line it follows.
- Note 12 (security, no defect): taken as offered. The findings paragraph says no detail quotes a `question` or a `viewOmitted` (D5).

## Review R41-CODE

[Observed] Code review 1, over `4d8185f29`, records `CONFIRM WITH EXCEPTIONS` with no blocking finding and four notes (`docs/reviews/syzygy-3efd-41/R41-CODE-REVIEW-RAW.md`). The repairs are in `814a56952` and `322d2b5a1`. The specification is unchanged.

- Note 1 (the brief's v31 comment sat above the v32 paragraph): repaired. The comment is back above `STATE_PARAGRAPH`, and `PAGE_VIEW_PARAGRAPH` follows it with its own comment.
- Note 2 (no test of a member on an object that does not take it): repaired. One test puts `pageType` or `viewOmitted` on the root, a subsection and a Pole, and `question` on a section and the root. Each draws `schema` at its path with the detail `is not a field of this form`, and no `page-view` or `figure-question` finding.
  - [Observed] The `hero` is the exception. A `pageType` or `viewOmitted` there draws the `hero` finding at `$.hero`, which an unnamed member such as `foo` on the hero draws too, in v24 and in v23. That meets the clause's "as a member a schema does not name is today". It does not meet its words "stays a `schema` finding", which name a kind the hero has never reported. A test pins this behaviour. Recorded as a residual: the next amendment of the requirement should say "stays the finding a member the schema does not name draws today".
- Note 3 (the scenario "Each page type owes its view" was not run with its own fixture): repaired. One test runs both arms with the scenario's six sections, five diagrams and three literal details.
- Note 4 (the rerender-measure strip was never mutated): recorded as equivalent. With the strip removed, `measureDraft` gives the same result, because the v24 shape check admits any string there and the ledgers read pages by named members. The probe test "measures a draft with its pages' types and omissions as the same draft without them" passes under that mutant.
- Unverified item (a diagram missing `home`): checked, and no repair was needed. The missing member is reported at `$.diagrams[i].home`, with or without a valid `kind`, so the home arm already suppresses the missing-view finding. A test pins both cases.
- [Observed] Mutation round 3 (`docs/evidence/syzygy-3efd-41/page-views-mutation-r3-2026-11-30.json`, at `322d2b5a1`) ran five mutants over these repairs:
  - two that let the schema admit a member elsewhere;
  - one that adds `dependency` to the deployment view;
  - one that narrows the home arm to `.home.target`;
  - the measure strip.
  - Four were killed, and the fifth is the equivalent recorded above.
