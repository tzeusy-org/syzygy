# Design — running example (version 2.66)

[Inferred] This is version 2.66 of REQ-polaris-generation-034, for syzygy-3efd.54.

- It is drafted on `agent/syzygy-3efd.54-spec` over reading depth 2.65 (`dossier-reading-depth`, row A-358, tag `polaris-dossier-reading-depth-v2.65`), as landed on main by #1076 at `1f7f1cb43`.
- Its code goes on `agent/syzygy-3efd.54`, based on the 2.65 code, and lands after it.

## D1. The version label, the predecessor and the numbers

- [Observed] On 2026-11-29 a sweep of the 480 origin refs (every `refs/remotes/origin/*` but `HEAD`) for a spec preamble "Candidate version 2.65" or later found 2.65 alone, on main and on the branches carrying it, and none for 2.66 or later. The highest adoption row on any ref was A-358 (2.65's), and no ref's `draft-schema.ts` defined a schema after v20.
  - So this change takes 2.66, row A-359, tag `polaris-dossier-running-example-v2.66`, draft schema v22 and brief v30 (2.65 took v21 and v29, which its code will define).
- [Observed] The predecessor, as landed at `1f7f1cb43`, hashes to `7ba83873a0867594cae74564b28760e222a946d78a13b77a83d06f4e5789f06f`. If 2.65 is rebound, this version is rebound the same way: the build script's four predecessor constants, the delta script's `PRED`, the checker's subjects digest, binding and delta, and the counter's chain.
- [Inferred] The 2.65 code is not on any origin ref yet. Where it, or the 2.64 code, uses `polaris-dossier-local-draft-v22` as an unsupported-schema value in a test, this version's code moves that value to v23 once v22 is defined, as 2.64's and 2.65's did.
- [Observed] REQ-034 goes from 392 scenarios to 401, and Polaris from 716 to 725.
- [Inferred] Placement: the eight paragraphs follow 2.65's earlier-schemas paragraph, the last paragraph of the latest draft schema, so each schema's paragraphs stay in schema order.

## D2. One example, named by the draft, told by existing paragraphs

- [Inferred] `example` is `{"title", "steps"}` and nothing more. A step names a paragraph the draft already writes, as a walk's step does (2.40); it carries no text of its own. So every word of the example is a claim block, labelled, cited, screened and reviewed where it stands, and the example itself states nothing.
- [Inferred] A step is a cited Inferred paragraph resting on sources. The bead asks for "a cited step"; an Unknown block or a judgement citing nothing cannot show the example at work. A withheld or Unknown render of that paragraph is still a step, its link landing on what renders, as a walk's does.
- [Inferred] The first step is the premise. No separate `premise` member: syzygy-3efd.55 checks what that paragraph cites, and naming it by place keeps one list.
- [Inferred] Only a section's own paragraphs or a subsection's, directly. A block inside a presentation element has no `id` when it sits in a collapsible section (2.15), and the bead's design forbids a ribbon target inside `<details>`; a direct paragraph always carries its `id`. Deep dives are left out because the tour runs across the argument pages a reader moves through in order; a deep dive is a side road.
- [Inferred] `steps` is typed as a list of handles, so the identity screen of 2.57 now reads every string at a `steps` member of any draft. Every earlier schema types `steps` as a list of objects, so a string there is already a `schema` finding; the screen can add a finding only to a draft that already fails.

## D3. Every page that holds a section carries a step

- [Inferred] The bead's outcome: "each page carries a cited step of it". A page is a page of the reading ledger, computed from the draft alone: `index.html` and each Pole's page. Check can compute it with no render, the ledger already does, and the rule names the page by Syzygy's path, never by the draft's words.
- [Inferred] Pages with no produced section (a Pole whose only section is the why section has none) need no step. Deep-dive and reference pages carry no step and no ribbon.
- [Inferred] The coverage findings are reported only when no step drew a finding: an unresolved step would otherwise also show as a missing page, two findings for one fault.

## D4. Forward through the pages

- [Inferred] A tour that goes back a page and forth again is not a tour. Steps must follow the pages' reading order (`index.html`, then the Poles' pages in order); several steps may share a page, in any order within it, since a page's own order is the draft's and a reader sees the steps listed together.
- [Inferred] The order finding compares each step with the last earlier step that resolved, so one bad step gives one finding, not one for every step after it.

## D5. The ribbon

- [Inferred] One `<nav>` on each page that holds a step, immediately after the reading legend, so it is the first thing a reader meets after learning how to read the page. It lists every step, so a reader sees the whole tour and where this page sits in it; the page's own steps are marked by weight and underline, plus visually hidden words, never colour alone.
- [Inferred] Links, not ids: each item links `#block-<id>`, the identity 2.15 gives every block outside a collapsible section. The ribbon adds no `id`, no byte to a paragraph and no script. Following a link under a chosen reading depth shows everything (2.65), so a deep step is never a dead link.
- [Inferred] It fails closed to nothing: where a step's paragraph is not drawn on its page at render (a section turned Unknown, the draft layer withheld), no ribbon renders anywhere, as a walk renders nowhere when its figure does not draw.
- [Inferred] The title is a short label: screened and withheld as one, and the only text of the draft the ribbon shows.

## D6. The analogy: a likeness and its limit

- [Inferred] An analogy explains by comparison, so it is framing, not a claim about the code: the `likeness` must be non-normative, which already means no citation, no anchor and no count among claims. That is how "framed as non-normative" is enforced without a new label.
- [Inferred] What the analogy owes the reader is where it breaks. The `limit` is the claim: Inferred, resting on sources, citing at least one. An Unknown limit, a judgement citing nothing or an execution-based limit is refused: the bead asks that the analogy cite where it stops holding.
- [Inferred] "Never labelled Observed": no draft form carries Observed (an agent never labels its own claim Observed), and the likeness is non-normative. The render adds no label. A scenario pins that nothing inside an analogy carries `data-epistemic="observed"`.
- [Inferred] An analogy goes wherever a presentation element may: a section's, subsection's or deep dive's paragraphs, and a collapsible section's elements.

## D7. The analogy findings

- [Inferred] The v22 schema document admits any paragraph form, with any label, in `likeness` and `limit`, so a wrong label is the `analogy` finding's alone, with a detail that says what is wanted; a missing member is a `schema` finding. This follows 2.20's hero omission.
- [Inferred] Finding order: the analogies, then the example, both after 2.65's findings and before 2.57's identity screening, as 2.59's and 2.64's findings sit.

## D8. The analogy's render

- [Inferred] An `<aside>` with the element's usual `id="element-<id>"` and `data-element`, a frame sentence and a heading in Syzygy's words, and the two blocks rendered as every block is. The frame says plainly that this is a comparison, not a description; the heading names the limit, so a reader never mistakes the likeness for the code.
- [Inferred] Under reading depth an analogy is one wrapped block and is promoted when its limit renders Unknown, by 2.65's rule unchanged.

## D9. Brief, earlier schemas and scenarios

- [Inferred] Brief v30 adds one paragraph after 2.65's reading depth paragraph, telling the author to start from a real test or example of the project (the premise .55 will check), to keep the steps in page order, and how to write an analogy's limit.
- [Inferred] A v21 or earlier draft is checked and rendered as 2.65 does; a v22 draft with neither member is checked and rendered as v21 apart from schema bytes. The provider mode renders neither.
- [Inferred] Nine scenarios: the ribbon's literal bytes on two pages; the per-step findings; order and coverage; a withheld step and a withheld draft layer; the browser (reflow at 1440 and 390 px, a link landing, a deep step shown); the analogy's render; the analogy findings; the earlier schemas; brief v30.

## D10. Composition and bytes

- [Inferred] The 2.66 code adds schema v22 and brief v30 (`draft-schema.ts`, `brief.ts`), the findings (`check.ts`), and the ribbon and analogy (`dossier-site.ts`). It moves only the pages of a v22 draft that hold a step or an analogy and that draft's check findings; the provider golden is unchanged.
