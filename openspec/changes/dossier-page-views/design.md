# Design — page views (version 2.74)

[Inferred] This is version 2.74 of REQ-polaris-generation-034, for syzygy-3efd.41 (pursuit 2026-11-21 wave 3, Q12 slice 2). It is drafted on `agent/syzygy-3efd.41-spec` over size and coverage 2.70 (`dossier-size-coverage`, row A-366) at `753943173`, and rebuilt over example premise 2.71 (`dossier-example-premise`, row A-369, tag `polaris-dossier-example-premise-v2.71`) once that landed on main at `92d17e615`, then over declarative recognizers 2.72 (`dossier-declarative-recognizers`, row A-370, tag `polaris-dossier-declarative-recognizers-v2.72`) once that landed at `72bd2086c`, then over atlas pages 2.73 (`dossier-atlas-pages`, row A-371, tag `polaris-dossier-atlas-pages-v2.73`) once that landed at `68be24de5`.

## D1. The version label, the predecessor and the numbers

- [Observed] A sweep on 2026-11-30 of main and the 66 `origin/agent/*` branches committed since 2026-11-28 found REQ-034 versions up to 2.70 on main, 2.71 on `agent/syzygy-3efd.55` (`dossier-example-premise`) and 2.72 on `agent/syzygy-3efd.45` (`dossier-declarative-recognizers`). 2.73 is held by the lead for syzygy-3efd.48 and is on no branch yet. So this version takes 2.74.
- [Observed] None of 2.71, 2.72 and 2.73 names a draft schema after v23 or a brief after v31 (a search of each landed spec for `draft-v24` and `brief-v32` finds none), so this version takes schema `polaris-dossier-local-draft-v24` and brief `polaris-dossier-brief-v32`.
- [Observed] Drafted over 2.70; 2.71 landed on main before any review, so it was rebuilt over 2.71 by the build script's four predecessor constants alone, the semantic delta regenerated and the checker and counter rewired after 2.71. 2.72 then landed, also before review, and it was rebuilt over 2.72 the same way. 2.73 then landed, also before review, and it was rebuilt over 2.73 the same way, as 2.70 was rebuilt over 2.69. 2.73 takes no draft schema or brief, so v24 and brief v32 stand.
- [Observed] The adoption row is A-372: the lead reserved A-370 for syzygy-3efd.45 (2.72) and A-371 for syzygy-3efd.48 (2.73), and gave schema v24 and brief v32 to this version, any schema or brief 2.73 needs taking the next ones (lead session, 2026-11-30).
- [Observed] REQ-034 goes from 469 to 478 scenarios over 2.73. No line of the predecessor is amended in place.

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
- [Inferred] Pins over earlier-schema drafts must not move. Any that does is a defect, to be shown against this spec's stated population with the recapture rule the lead set for .47.

## Residuals

- [Inferred] The omission's reason is not shown to readers (D4).
- [Inferred] No rule checks that a page's type fits its content, or that a figure answers its question (D3).
- [Inferred] The table's kinds are a judgement, Inferred until a corpus measure shows how often each type's view is drawn.
