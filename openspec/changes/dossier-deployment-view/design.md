# Design — dossier deployment view (version 2.77)

Each decision below is an agent decision under VIS-4 as amended by D10, recorded here with its alternatives.

## D1. The version label, the predecessor and the numbers

- [Observed] The lead reserved these slots for bead syzygy-3efd.42 on 2026-11-30:
  - REQ-polaris-generation-034 version 2.77;
  - row A-375;
  - draft schema v26 and brief v34, if they are needed.
- [Observed] Versions 2.75 (syzygy-3efd.46, decision-record harvest) and 2.76 (syzygy-ea4w.8, glossary terms, schema v25, brief v33) hold the versions between. Neither had landed on main when this was drafted; 2.75 landed at `10759ec70` (A-373) and 2.76 at `19c2dac61` (A-374), both on 2026-12-01.
- [Observed] So this text was built over page views 2.74 (A-372, `46aa4aaa2`), was rebuilt over the decision-record harvest 2.75 (A-373, `10759ec70`), which changes neither the draft schema (v24) nor the brief (v32), and is rebuilt over the glossary terms 2.76 (A-374, `19c2dac61`): schema v26 is schema v25 plus table v2, and brief v34 is brief v33 plus the deployment paragraph, still placed after the page-view paragraph brief v32 gave and brief v33 keeps. `deployment_view_rebuild_proof.py` proves the rebuild: the predecessor's lines are all kept, and every difference from the build over 2.75 is a constant substitution or a listed R42-CODE repair (record `docs/evidence/syzygy-3efd-42/deployment-view-rebuild-2-76-proof.json`, 0 unaccounted). The build script changes only its predecessor constants for that: `PREDECESSOR`, `PRED_*` and `ANCHOR`.
- [Observed] Over 2.76, REQ-034 goes from 499 to 510 scenarios (+11), and Polaris from 829 to 840. Over 2.75 the figures were 486 to 497 and 816 to 827; over 2.74, 480 to 491 and 810 to 821 (re-derived after review R-DEPLOY-SPEC-1, which added two scenarios; D9).
  - Both counts are by script: `grep -c '^#### Scenario:'` over the two spec files.
  - After each rebuild, the figures are those of the version beneath plus eleven.
- [Inferred] Every schema literal of the predecessor comes from `PRED_SCHEMA`, so the text names only schemas its composition defines. A rebuild over a later predecessor changes these constants and retires every review bound to the earlier build (rule 10).

## D2. Schema v26 changes no member and is the switch

- [Inferred] The view needs no new author input. The facts it rests on are Syzygy's own (version 2.7 and the infrastructure recognizers of 2.14), and so is the table entry that counts it. But it changes a v26 draft's findings, because a deployment page with no placement then passes, and it changes the render's bytes: the infrastructure map's figure and line, a deployment page's figure and `computedMaps.deploymentView`.
- [Inferred] The project's rule since 2.33 is that a draft keeps the findings and bytes it was written to get. So the change needs a version switch.
- [Inferred] Schema v26 is that switch. It is the predecessor schema with only its version constant changed, plus the table named in the `pageType` description. Brief v34 issues it.
- Alternatives:
  - (a) Apply to every v24 or later draft. That changes the findings and bytes of drafts written to 2.74's text. Rejected.
  - (b) Switch on the render alone, with no schema bump. Then check and render would read different tables for the same draft. Rejected.
  - (c) A new optional member such as `useDerivedView`. That asks the author for something Syzygy can decide from declared facts. Rejected.

## D3. Rule `deployment-view` version 1: what it draws

- [Inferred] It reads three of the five infrastructure recognizers:
  - `compose-file`;
  - `kubernetes-manifest`;
  - `terraform-configuration`.
- [Inferred] It leaves out `makefile` and `cmake-lists`, because a make target or a CMake target says what is built, not where it runs. Q12's deployment view is "where it runs".
- Boxes are drawn from the facts:
  - `service` gives `service <service>`, with `: <image>` where its file lists exactly one image for it;
  - `kubernetes-object` gives `<kind> <name>`, or `<kind> with no name`;
  - `terraform-resource` gives `<type> <name>`;
  - `terraform-module` gives `module <name>`.
- [Inferred] Arrows come only from `service-depends-on`, within one file and between two declared services. They mean what the file declares, never what happens at run time.
- [Inferred] No box of one file joins another file's. A Compose service and a Kubernetes object of the same name may be the same thing, but nothing declares that. Joining them would be the guess the bead forbids.
- [Inferred] Ports draw nothing and stay in the map's list. A port box would double the figure's size and add no relation.
- [Inferred] The view is one figure, not one per file.
  - It answers the deployment page's one question.
  - It is the same figure on the map page and on a deployment page.
  - It keeps check's decision (drawn or not) to a single count.
- [Inferred] The bound is the computed-map bound of version 2.9: at most 25 boxes in a drawing. Over the bound, the boxes are listed and not drawn, as the CI pipeline map lists a workflow with too many jobs, so nothing is cut silently.
  - [Observed] Version 2.9 also says "a large map is a sequence of figures, never one shrunk drawing".
  - [Inferred] Splitting the view into a sequence of figures would split it at arbitrary box counts. It would then no longer be one view a page can show. Listing keeps it whole.
- Alternative: one figure per declaring file, as the CI pipeline map does per workflow.
  - Rejected for this version: a deployment page would then carry many figures, and "drawn" would need a rule across files.
  - Recorded as a residual.

## D4. Four states, a reason, and absence only where Syzygy read everything (VIS-2)

- `drawn`: 1 to 25 boxes.
- `too-many`: more than 25 boxes.
- `none-declared`: no box and no reason.
- `unknown`: no box and a reason.
- The reason is the first that applies, each read from named counts (amended after R-DEPLOY-SPEC-1 B1 and B2; D9):
  - `manifests`: the member is not established;
  - `withheld`: an entry's `secretPathsLeftOut` is more than 0;
  - `set-apart`: an entry's `setApart` is more than 0;
  - `unread`: an entry's `unknown` or `filesNotListed` is more than 0;
  - `values-left-out`: an entry's `valuesLeftOut` is more than 0;
  - `not-listed`: the member's `factsNotListed` is more than 0.
  - The entries are the three of `compose-file`, `kubernetes-manifest` and `terraform-configuration`. The list is the import rule's (version 2.39) over these three entries.
- [Inferred] Saying "nothing is declared" where a Compose file failed to parse, was set apart, was left out for its path, or had its one service dropped by the value check would be a false zero. So the omission sentence needs a null reason, and anything less is Unknown, with its reason in words.
- [Inferred] Where boxes exist and a reason is not null, the view is still `drawn` (or `too-many`), and it is partial. Both placements then carry `This view may be incomplete: <words>.` after the figure (R-DEPLOY-SPEC-1 N6), so a reader of the deployment page is told as plainly as a reader of the map.

## D5. Table v2, and how it interacts with v1

- [Inferred] The page-view table is versioned data, so an entry that changes what counts as a page's view is a new table: `polaris-dossier-page-views-v2`.
  - Its six rows and their kinds are v1's, byte for byte and in order.
  - The `deployment` row adds a derived view, `deployment-view`.
- [Inferred] Table v1 is not edited and stays in force for the drafts written to it (schema v24 and earlier that carry `pageType`; the rebuild over 2.76 made that v25 and earlier). Table v2 is read for schema v26 only.
- [Inferred] So "adding an entry" never reaches back into a v24 draft's findings. Both tables live side by side in the code as frozen data, and the schema version picks one.
- [Observed] A sweep of every tracked `.ts`, `.py`, `.md` and `.json` file for `page-views-v1` and `PAGE_VIEW_TABLE` at `46aa4aaa2` finds the table id in:
  - `page-views.ts`, which defines it;
  - `draft-schema.ts`, in the comment for v24 and the `pageType` description;
  - `brief.ts`, in the page-view paragraph, and `brief.test.ts`;
  - the 2.74 change package and its build scripts;
  - PROJECT-STATUS and the openspec index;
  - row A-372.
- [Observed] No reader outside those publishes the id: the table is never in `machine.json` or a page.
- [Inferred] The code therefore keeps `PAGE_VIEW_TABLE_ID`/`PAGE_VIEW_TABLE` as v1, adds v2 beside them, and makes the v26 schema description and brief v34 name v2.
- Alternative: edit v1 in place. Rejected, because a table's identifier would then name two contents.

## D6. Where the view is drawn

- [Inferred] On the infrastructure map, which version 2.14 left without a figure "a later version's". The figure goes immediately before the fact list, as the CI map's figures precede their lists. Its coverage line says which rule drew it.
- [Inferred] On a produced deployment page with no placement of its own, where the state is `drawn`. It goes where the page's own figures go, so the page leads with the view it owes.
  - A placement the author draws replaces it, because the author's view is curated and may say more.
  - Only that page type shows it.
- [Inferred] The figure's labels are the member's admitted and value-checked fact values, which the map's list already prints. So the figure adds no text the dossier did not already publish.
- [Inferred] The figure on a page does show that the page is a deployment page, which is the purpose of the view. No `pageType` value is printed anywhere, and `machine.json` lists no pages for it.
- [Inferred] `computedMaps.deploymentView` gives a reader of `machine.json` the state and counts, Unknown included.

## D7. Findings

- [Inferred] Check and render read the same facts: the same tree, the same bound policy and the same recognizers (version 2.7).
  - Check computes the state from the facts it derives, and never records it. The render recomputes it from its member.
  - A draft that passes check because the view is drawn therefore renders with the view drawn.
- [Inferred] One new detail:
  - Rule: a `viewOmitted` on a deployment page that the derived view already serves is refused.
  - Detail: `` <place>: Syzygy draws the deployment view the repository declares on this page; remove `viewOmitted` ``.
  - Why it is its own detail: 2.74's "the page draws the view its type owes" would wrongly suggest the author drew it.
- [Inferred] Where the state is not `drawn`, the page owes its view exactly as in 2.74. The author draws a placement from what the repository says, or gives the reason.

## D8. Bytes

- [Inferred] The code (`agent/syzygy-3efd.42`, after review) adds:
  - schema v26 and brief v34;
  - `deployment-view.ts` in `packages/polaris-dossier`, a pure function over manifest facts giving boxes, arrows and state, used by check and by the render;
  - table v2 as frozen data beside v1 in `page-views.ts`, and the v26 reading in `pageViewFindings`;
  - the derived view's model in the local render data, so the site draws it and computes nothing;
  - the figure and sentences on the infrastructure map, and the figure on a deployment page, in `dossier-site.ts`;
  - `computedMaps.deploymentView`.
- [Inferred] Bytes move for a v26 draft only. The provider golden does not change: the provider mode has no computed map and no `pageType`.
- [Inferred] Tests:
  - fixtures for a Compose file, a Kubernetes manifest and a Terraform configuration, and a tree with none, each with literal boxes, arrows and state;
  - an unreadable Compose file, giving Unknown `unread`; a set-apart file, a file left out for its path and a value left out, each giving its reason; a drawn view beside an unreadable file, giving the partial sentence;
  - 26 services, giving too-many;
  - the deployment page in its three cases;
  - a v24 draft over the same tree;
  - brief v34.

## Residuals

- [Inferred] A Compose override file (`compose.override.yaml`) declares its services again, and they draw boxes of their own. The view does not merge an override into its base file, because merging is Compose's run-time semantics and not a declaration.
- [Inferred] One figure for the whole tree may mix a Compose stack, a Kubernetes manifest and a Terraform configuration that describe different environments. The boxes' labels say which kind each is. A per-file or per-environment view is a later version's.
- [Inferred] Helm charts, Kustomize overlays, Nomad, Pulumi, CloudFormation and serverless manifests are not read: no recognizer of version 2.14 reads them.
- [Inferred] A Kubernetes `Service` selecting a `Deployment` by labels is a relation the recognizer does not read, so it draws no arrow.

## D9. Review R-DEPLOY-SPEC-1 (REVISE) and the rulings on it

- [Observed] The review of `d2ad2a76d` returned REVISE with four blocking findings and seven notes. The raw is `docs/reviews/syzygy-3efd-42/R-DEPLOY-SPEC-1-RAW.md`. The lead ruled on each, as agent decisions recorded here.
- B1, `valuesLeftOut`: `none-declared` requires every dropped count zero over the three entries, the import rule's list, and the member's `factsNotListed` zero; otherwise `unknown` with its reason (D4). Scenario added.
- B2, unread candidates: the reasons `withheld` and `set-apart` are added and every reason names the counts it reads (D4). Scenario added, with the set-apart Compose file and the other two reasons in its AND clauses.
- B3, the page copy and version 2.9's style rule:
  - Decided: one form on a deployment page, its drawing followed by its text form, both always shown, so the page carries no map style rule and 2.9's sentence that only a map page carries one holds unchanged.
  - The amendment is stated in the requirement as this version's change: 2.9's two forms switched by the container query hold on a map page, not on a deployment page.
  - "Nowhere else in the page does anything change" is replaced by the enumerated list: the figure, the partial sentence, and the figure-question style rule where the figure's question is the first on the page.
  - Alternative: carry `MAP_FORMS_CSS` and the width query on that page. Rejected, because 2.9's rule would then need a second exception and a deployment page would carry styles for a form switch it does not need.
- B4, the index and the counts:
  - The index is `map-infrastructure-1` on the map and `_deployment-section-<id>` or `_deployment-deep-dive-<id>` on a page. The requirement states every id it produces: `diagram-title-`, `diagram-text-`, the drawing's `aria-labelledby` and `aria-describedby`, and the marker `arrow-`.
  - It cannot collide: a diagram's identity is a handle, whose first character is a letter or digit, so no draft figure's ids begin with `_` after their prefix. Section and deep-dive ids are kept apart by the two infixes.
  - Counting: the copy is a map figure (2.9), not a figure of the draft. Figure fit, the reading ledger, the fidelity verdict, the name index and the contents do not count it; the size report measures the page as rendered, so the page's measures include it.
  - [Inferred] The lead leaned to "counts where it renders, like any figure". This decides otherwise for every count but the size report, for three reasons:
    - figure fit and the ledger are advice to the author about the author's figures, and this one is Syzygy's;
    - counting it would make a draft's check record change when only the repository's infrastructure files change, while the draft is the same;
    - the map's copy of the same figure is already not counted, by 2.9.
  - The size report measures bytes, which do change, so it counts them.
- N5: every schema literal now comes from `PRED_SCHEMA`; the head, the README, the proposal and the table paragraph say v24 or earlier, v25 or earlier since the rebuild over 2.76 (D1).
- N6: the partial sentence on both placements (D4).
- N7: a Kubernetes `Secret` gives a box of its kind and name alone, the two values 2.14's list already shows, and nothing of its data, which no recognizer reads. Stated in the rule and in the non-goals. The bead's "Secret objects are never shown" is met as "no Secret data is ever shown".
- N8: the requirement quotes the tally `<b> boxes and <a> arrows, derived by Syzygy: 0 observed, <n> inferred, 0 unknown.` and says the legend lists the Inferred line style; the Compose scenario quotes the tally.
- N9: Compose networks, volumes, environment values and env files, and Kubernetes selectors, `data`, `stringData` and `spec`, are named as fields the rule never reads, in the rule and in the non-goals.
- N10: the delta script's docstring names the script itself.
- N11: no repair; recorded by the reviewer.

## D10. Code review R42-CODE (CONFIRM WITH EXCEPTIONS) and the rulings on it

- [Observed] R42-CODE reviewed the code at `ce58de8e0`: 0 blocking findings, 9 notes. The raw is `docs/reviews/syzygy-3efd-42/R42-CODE-REVIEW-RAW.md`. The lead ruled on each note; the rulings are agent decisions.
- N1: words, not a style rule, mark Inferred on each item of the page's text form: each item of `<ol class="deployment-list">` ends with ` (inferred)`.
  - The page carries no map style rule (B3), and no other rule on it reaches `li.inferred`, so before this only the legend and tally marked it.
  - The other option, an epistemic rule the page already carries, does not exist for Inferred: the only page-wide epistemic rule is `[data-epistemic="unknown"]`.
  - The map's own list is unchanged: its rule styles `li.inferred`.
- N2: `reasonOf` fails closed. Where any of the three recognizer entries is missing from the member, the reason is `manifests`, so the view is Unknown and never `none-declared`.
- N3: the renderer's map bound and the rule's bound are one constant, exported from the rule.
- N4: the exports are kept and used: a test pins table v2 against table v1 with literal rows.
- N5 and N6: the integration tests add the combined Kubernetes-plus-Terraform tree, the 26-service Compose tree through `machine.json`, and the withheld and values-left-out reasons end to end; the last is the second killer of the `valuesLeftOut` guard.
- N7: a deployment page that check passed as served by the view, and that has no `viewOmitted`, never renders silently without it.
  - Check passes such a page only where its view is `drawn`. So where the render's view is not `drawn`, check and render read different members.
  - The page then holds a fixed Unknown sentence in the figure's place, `The deployment view is Unknown at this render: check drew it from the tree, and this render did not derive it.`, with `data-deployment-view` the render's state.
  - Alternative: share check's derived result with the render. Rejected: check's report and record do not carry the member, and adding it would change their bytes for every draft.
  - A page with `viewOmitted` keeps the 2.74 notice and gets no sentence: check passed it only where the view was not drawn.
- N8: landing preparation: row A-375 with its population list, and the head banner by the row.
- N9: no repair. check:all, the browser and a live run are outside a code review.
