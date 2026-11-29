# Design — running example (version 2.66)

[Inferred] This is version 2.66 of REQ-polaris-generation-034, for syzygy-3efd.54.

- It was drafted on `agent/syzygy-3efd.54-spec` over reading depth 2.65 (`dossier-reading-depth`, row A-358), as landed on main by #1076 at `1f7f1cb43`, and rebuilt on 2026-11-29 over salience ranking 2.80 (`dossier-salience`, row A-360, tag `polaris-dossier-salience-v2.80`), which landed on main over 2.65 first. Salience adds no draft schema, brief, finding or draft member, so nothing of this version moves but its predecessor, its preamble and its census.
- Its code goes on `agent/syzygy-3efd.54`, based on the 2.65 code, and lands after it.

## D1. The version label, the predecessor and the numbers

- [Observed] On 2026-11-29 a sweep of the 480 origin refs (every `refs/remotes/origin/*` but `HEAD`) for a spec preamble "Candidate version 2.65" or later found 2.65 alone, on main and on the branches carrying it, and none for 2.66 or later. The highest adoption row on any ref was A-358 (2.65's), and no ref's `draft-schema.ts` defined a schema after v20.
  - So this change takes 2.66, row A-359, tag `polaris-dossier-running-example-v2.66`, draft schema v22 and brief v30 (2.65 took v21 and v29, which its code will define).
- [Observed] The predecessor, salience 2.80 as on main at `b96e0e6f`, hashes to `87274b00d2899055f80499bed94108e85d678612806d2182b3e095c238a572ee`. If 2.80 is rebound, this version is rebound the same way: the build script's four predecessor constants, the delta script's `PRED`, the checker's subjects digest, binding and delta, and the counter's chain.
- [Inferred] The 2.65 code is not on any origin ref yet. Where it, or the 2.64 code, uses `polaris-dossier-local-draft-v22` as an unsupported-schema value in a test, this version's code moves that value to v23 once v22 is defined, as 2.64's and 2.65's did.
- [Observed] REQ-034 goes from 399 scenarios to 409, and Polaris from 729 to 739 (main's total, with salience 2.80 and verdict screening 2.63).
- [Inferred] Placement: the eight paragraphs follow 2.65's earlier-schemas paragraph, which 2.80 carries unchanged, the last paragraph of the latest draft schema, so each schema's paragraphs stay in schema order.

## D2. One example, named by the draft, told by existing paragraphs

- [Inferred] `example` is `{"title", "steps"}` and nothing more. A step names a paragraph the draft already writes, as a walk's step does (2.40); it carries no text of its own. So every word of the example is a claim block, labelled, cited, screened and reviewed where it stands, and the example itself states nothing.
- [Inferred] A step is a cited Inferred paragraph resting on sources. The bead asks for "a cited step"; an Unknown block or a judgement citing nothing cannot show the example at work. A withheld or Unknown render of that paragraph is still a step, its link landing on what renders, as a walk's does.
- [Inferred] The first step is the premise. No separate `premise` member: syzygy-3efd.55 checks what that paragraph cites, and naming it by place keeps one list.
- [Inferred] Only a section's own paragraphs or a subsection's, directly. A block inside a presentation element has no `id` when it sits in a collapsible section (2.15), and the bead's design forbids a ribbon target inside `<details>`; a direct paragraph always carries its `id`. Deep dives are left out because the tour runs across the argument pages a reader moves through in order; a deep dive is a side road.
- [Inferred] `steps` is typed as a list of handles, so the identity screen of 2.57 now reads every string at a `steps` member of any draft. Every earlier schema types `steps` as a list of objects, so a string there is already a `schema` finding; the screen can add a finding only to a draft that already fails.

## D3. Every page that holds a section carries a step, or is declared passed by

- [Inferred] The bead's outcome: "each page carries a cited step of it". A page is a page of the reading ledger, computed from the draft alone: `index.html` and each Pole's page. Check can compute it with no render, the ledger already does, and the rule names the page by Syzygy's path, never by the draft's words.
- [Inferred] A bare every-page rule forces filler (review finding 1): on a page the example does not honestly reach, a licensing or tooling Pole say, or one whose honest content is Unknown, the author would have to write a cited Inferred paragraph only to hold a step, which the fidelity review would pass. So `example.passesBy` declares such a page, by one of its sections, with a short reason, as 2.26's `worthKnowingNone` declares a Pole with no mark: Syzygy says on the page, in its own words, that the example does not pass through it, never shows the reason, and the fidelity reviewer reads the reason and gives an advisory finding where the packet shows the example does pass there. An undeclared page with no step is the finding.
- [Inferred] An entry names a section, not a Pole, because a Pole is named by its label, which is draft text, while a section identity is a handle the identity screen already reads (`sectionId`). An entry for a page that holds a step, a second entry for one page, and an entry whose section is on no page are each refused.
- [Inferred] Pages with no produced section (a Pole whose only section is the why section has none) need no step. Deep-dive and reference pages carry no step and no ribbon.
- [Inferred] The coverage findings are reported only when no step and no entry drew a finding: an unresolved step would otherwise also show as a missing page, two findings for one fault.

## D4. Forward through the pages

- [Inferred] A tour that goes back a page and forth again is not a tour. Steps must follow the pages' reading order (`index.html`, then the Poles' pages in order); several steps may share a page, in any order within it, since a page's own order is the draft's and a reader sees the steps listed together.
- [Inferred] The order finding compares each step with the last earlier step that resolved, so one bad step gives one finding, not one for every step after it.

## D5. The ribbon

- [Inferred] One `<nav>` on each page that holds a step or is passed by, immediately after the reading legend. On every page the legend precedes the page's header and heading, so the ribbon does too: the keyboard order is skip link, contents navigation, the legend's switches, the ribbon's links, then the page (review note 9). That order is accepted and stated: the ribbon is navigation, named by its own label, and it sits with the legend, the other page-wide navigation, rather than inside each page's own header, whose markup differs between the landing page and a Pole's. It lists every step, so a reader sees the whole tour and where this page sits in it; the page's own steps are marked by weight and underline, plus visually hidden words, never colour alone.
- [Inferred] The page's own steps are bold and underlined, and every other ribbon link carries no underline, so the underline marks them alone (review note 5: no rule of the site removes the user agent's link underline, so "an underline" alone would mark every item).
- [Inferred] A step that 2.26 lifts into the worth-knowing callout renders there, not in its section; its id goes with it, so the ribbon's link lands on the callout's copy, on the same page and outside any `<details>` (review note 10).
- [Inferred] Links, not ids: each item links `#block-<id>`, the identity 2.15 gives every block outside a collapsible section. The ribbon adds no `id`, no byte to a paragraph and no script. Following a link under a chosen reading depth shows everything (2.65), so a deep step is never a dead link.
- [Inferred] It fails closed to nothing, a stated residual (review note 11): where a step's paragraph is not drawn on its page at render (a section turned Unknown, the draft layer withheld), no ribbon renders anywhere, as a walk renders nowhere when its figure does not draw.
- [Inferred] The title is a short label: screened and withheld as one, and the only text of the draft the ribbon shows.

## D6. The analogy: a likeness and its limit

- [Inferred] An analogy explains by comparison, so it is framing, not a claim about the code: the `likeness` must be non-normative, which already means no citation, no anchor and no count among claims. That is how "framed as non-normative" is enforced without a new label.
- [Inferred] What the analogy owes the reader is where it breaks. The `limit` is the claim: Inferred, resting on sources, citing at least one. An Unknown limit, a judgement citing nothing or an execution-based limit is refused: the bead asks that the analogy cite where it stops holding.
- [Inferred] Both halves are checked two ways (review note 4): the `analogy` finding tests each label, and the counted fidelity review tests what each says. The packet already answers `anchor-does-not-support` for a non-normative block whose label does not fit; for a v22 draft it also says to judge the limit as it reads with its likeness, supported only where its spans show where that comparison fails (review finding 3), and names the analogy's two blocks among the claims a presentation element carries. That is `review-packet.ts`, listed in D10.
- [Inferred] "Never labelled Observed": no draft form carries Observed (an agent never labels its own claim Observed), and the likeness is non-normative. The render adds no label. A scenario pins that nothing inside an analogy carries `data-epistemic="observed"`.
- [Inferred] An analogy goes wherever a presentation element may: a section's, subsection's or deep dive's paragraphs, and a collapsible section's elements.

## D7. The analogy findings

- [Inferred] The v22 schema document admits any paragraph form, with any label, in `likeness` and `limit`, so a wrong label is the `analogy` finding's alone, with a detail that says what is wanted; a missing member is a `schema` finding. This follows 2.20's hero omission.
- [Inferred] Finding order: the analogies, then the example, both after 2.65's findings and before 2.57's identity screening, as 2.59's and 2.64's findings sit.

## D8. The analogy's render

- [Inferred] An `<aside>` with the element's usual `id="element-<id>"` and `data-element`, a frame sentence and a heading in Syzygy's words, and the two blocks rendered as every block is. The frame says plainly that this is a comparison, not a description; the heading names the limit, so a reader never mistakes the likeness for the code.
- [Inferred] Under reading depth an analogy is one wrapped block, promoted by 2.65's rule unchanged where anything it renders is Unknown, its limit or a withheld likeness among them (review note 6).

## D9. Brief, earlier schemas and scenarios

- [Inferred] Brief v30 adds one paragraph after 2.65's reading depth paragraph, telling the author to start from a real test or example of the project (the premise .55 will check), to keep the steps in page order, and how to write an analogy's limit.
- [Inferred] A v21 or earlier draft is checked and rendered as 2.80 does; a v22 draft with neither member is checked and rendered as v21 apart from schema bytes. The provider mode renders neither.
- [Inferred] The identity screen's reach over `steps` is the one exception to "checked exactly as 2.80": a draft that already fails, with a secret-shaped string in a walk's or route's `steps`, may gain a `schema` finding and a scrubbed value (review note 7). That only strengthens screening (SEC-5 is not weakened), so it is no owner question.
- [Inferred] Ten scenarios: the ribbon's literal bytes on two pages; the per-step findings; order and coverage; a page declared passed by, and the pass-by findings; a withheld step and a withheld draft layer; the browser (reflow at 1440 and 390 px, a link landing, a deep step shown); the analogy's render; the analogy findings; the earlier schemas; brief v30.

## D10. Composition and bytes

- [Inferred] The 2.66 code adds schema v22 and brief v30 (`draft-schema.ts`, `brief.ts`), `steps` in the identity screen (`identity-screen.ts`), the findings (`check.ts`), the packet sentences (`review-packet.ts`), and the ribbon and analogy (`dossier-site.ts`). It moves only the pages of a v22 draft that hold a step, a pass-by or an analogy, that draft's check findings and its fidelity packet; the provider golden is unchanged.

## Review

[Observed] One fresh-context review, `R-EXAMPLE-SPEC-1` (raw byte-identical at `docs/reviews/syzygy-3efd-54/R-EXAMPLE-SPEC-1-RAW.md`), read the package at `5d2e1c215` (spec sha256 `9ee27119361e4f11296dd6ef35a0bdde43123776662e86324d76f147e08a75a3`) and said `REVISE`: 3 blocking findings and 9 notes. All twelve are repaired in one round; no confirmation round is run (D10). After the repair, the spec was rebuilt over salience ranking 2.80 when that landed on main (D1); the reviewed text is the one built over 2.65.

| # | Kind | Finding | Disposition |
|---|---|---|---|
| 1 | Blocking | Every page must carry a step, which forces filler paragraphs | Repaired: `example.passesBy`, a declared pass-by with a reason, rendered as a Syzygy sentence in the ribbon, reason never rendered, read by the fidelity reviewer; four pass-by findings; the coverage finding now spares a declared page; the brief says never to write a paragraph only to give a page a step; a new scenario (D3) |
| 2 | Blocking | `a4`'s missing `limit` is reported at the member's path with `is required` | Repaired: the scenario reads `$.sections[1].paragraphs[4].limit` with `is required`, and the schema paragraph says where a missing member is reported |
| 3 | Blocking | "Judge the limit as read with its likeness" had no mechanism | Repaired: the packet sentence 2.66 adds is stated, with its place; the presentation-element list names the analogy; `review-packet.ts` is in D10; the analogy render scenario pins it (D6) |
| 4 | Note | Non-normative is checkable two ways | Repaired: the analogy paragraph names both, the label finding and the counted review (D6) |
| 5 | Note | "An underline" marks nothing when every link is underlined | Repaired: other ribbon links carry no underline; the browser scenario asserts `none` on them (D5) |
| 6 | Note | The analogy's depth wording was narrower than 2.65's rule | Repaired: promoted by 2.65's rule unchanged where anything it renders is Unknown (D8) |
| 7 | Note | The `steps` screen breaks "same findings" for a failing earlier draft | Repaired: the earlier-schemas paragraph names that exception (D9) |
| 8 | Note | Scenario 1 had one subsection; scenario 2's `o1` was unlabelled | Repaired: two subsections, the second empty; `o1` Inferred, citing one file |
| 9 | Note | The ribbon precedes the page's heading | Accepted and stated: the order is in the ribbon paragraph and D5 |
| 10 | Note | A step lifted into the worth-knowing callout is linked there | Repaired: stated in the ribbon paragraph and D5 |
| 11 | Note | The fail-closed ribbon vanishes silently | Stated as a residual in the ribbon paragraph, D5 and the proposal's residuals |
| 12 | Note | PROJECT-STATUS said the non-normative comparison cites | Repaired: "pairing a non-normative comparison with a cited limit saying where it stops holding" |
