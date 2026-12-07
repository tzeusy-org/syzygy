# Design — walk coverage (version 2.58)

[Inferred] This is version 2.58 of REQ-polaris-generation-034, for syzygy-3efd.34.

- It is drafted on `agent/syzygy-3efd.34-spec` over identity screening 2.57 (`dossier-identity-screening`, row A-350, tag `polaris-dossier-identity-screening-v2.57`), which is unlanded on `agent/syzygy-3efd.95-spec` at `707506f2a` (after its review 1 repairs and the scrub's spellings). This branch is rebased onto that commit, and this version rebuilt over the repaired bytes.
- Its code is on `agent/syzygy-3efd.34`, from main.

## D1. The version label, the predecessor and the numbers

- [Observed] REQ-034 versions above main run to 2.57 (A-350, on `agent/syzygy-3efd.95-spec`).
  - The sweep covered all 459 origin refs for a spec preamble "Candidate version 2.58" to "2.60", and for an adoption row A-351. It found none.
  - So this change takes 2.58, row A-351 and tag `polaris-dossier-walk-coverage-v2.58`.
- [Observed] The predecessor hashes to `6417b20cc1e9e640ff6add987c7e1761452f374d1166ed1b7708204ef3dbda4c`. If 2.57 is rebound, this version is rebound as 2.57's design D1 describes: the build script's four predecessor constants, the delta script's `PRED`, the checker's `WCOV_SUBJECTS` digest, `wcov_binding` and `wcov_delta`, and the counter's chain.
- [Observed] REQ-034 goes from 351 scenarios to 353, and Polaris from 675 to 677.
- [Inferred] Placement: both paragraphs follow the walk advice's bytes paragraph of 2.51, the last walk text in the requirement, so 2.40's render paragraph and 2.51's advice are carried byte for byte.

## D2. The pairing rules

- [Inferred] By `:has()` within the `<figure>`, pairing list item `n` with the box whose id ends in `-n`. Every walk id is `walk-<diagram>-<n>` and a figure holds one walk, so the suffix names the step without a new attribute, and the walk's markup is version 2.40's byte for byte. A step number is at most 12, so twelve selectors per direction cover every walk.
- [Inferred] "Holds the focus" is `:focus-within` for an item, whose two links are both the step's, and for a box only its `walk-source` link holding the focus (`.walk-node[id$="-n"]>.walk-source:focus` inside `:has()`): a step box may also hold a zoom link of version 2.50, which is not the step's and outlines nothing (R-WALKCOV-SPEC-1 finding 1). A box with no `walk-source` link is reached by the pointer alone; its item still outlines it.
- [Inferred] The fallback: a selector list holding `:has()` is dropped whole where a browser does not support it, and nothing is under the pointer on a touch screen; following a step's link still outlines its box by version 2.40's `:target` rule, which is unchanged.

## D3. Edge boxes

- [Observed] The drawing places each edge's label box (`renderDiagramSvg` in `diagram-layout.ts`: the wanted boxes, then placement and sliding). The layer's edge box takes that box's position and size, as a node box takes its node's.
- [Inferred] Only on a walked figure: that is where the layer lies, and 2.40's rule that a drawing other than 1048 px is never scaled is what makes the layer's CSS pixels the drawing's. A figure with no walk would need a new layer and would move pages version 2.40 leaves alone; a `zoom-only` layer lets the pointer through to the drawing (2.50), and an edge box there would take it back.
- [Inferred] Only an edge with a citation link of its own: an edge in Syzygy's words carries none of the draft's, and a withheld edge renders no citation.
- [Inferred] The trade-off of 2.53 for node tooltips applies to edge labels under a box: the box takes the pointer, so the drawing's echo of the line and its tooltip do not show there. The box's outline stands for them, and the figure's list keeps every label in full.

## D4. Walk coverage

- [Inferred] Steps over elements, per walk, as the bead's design states. Elements are those a step may name by 2.40, so the share is of what a walk could reach. A view whose base map is not established at check has an Unknown count, written `null`, never zero (VIS-2).
- [Inferred] A member of its own, not a field of `walkAdvice`: 2.51 states that member's bytes exactly, and coverage is a count, not an advisory a change to the draft clears. It is on the report only, like the other advice members, and gates nothing.
- [Inferred] The figure identity it names is a handle, screened as an identity by version 2.57.

## D5. The scenarios

- [Observed] The first is the browser test's draft, `walkInput()`: three steps over five nodes, the third naming the withheld node, and four edges each with a cited source page; each direction under focus and pointer, four edge boxes after the five node boxes, no script (R-WALKCOV-SPEC-1 finding 2: the first text described a draft no test builds). A second browser test focuses a step box's zoom link (`zoomInput(true)`) and finds the item not outlined.
- [Inferred] The second is the unit test's literals: a section walk of three steps over five nodes and a deep-dive walk of two over two, sections first.

## D6. Composition, bytes and code

- [Inferred] 2.57: no sentence changed.
- [Observed] Bytes: against main the code moves the pages holding a walk (their stylesheet gains the pairing and edge-box rules, and their layer the edge boxes) and check's report (one member). No page holding no walk, no record, `machine.json`, `dossier.json`, brief, draft schema or provider-mode byte moves; the provider golden is unchanged.

## Review

[Observed] One independent fresh-context review (CC-REV-4), R-WALKCOV-SPEC-1, reviewed `7a22204cd` (install `53945de90`) and records `REVISE` (raw: `docs/reviews/syzygy-3efd-34/R-WALKCOV-SPEC-1-RAW.md`, line 2) with two blocking findings (1, 2) and three notes (3 to 5). All were taken up in one round; none was overruled and no confirmation round is run (one non-gating review under D10).

- Finding 1 (blocking), `:focus-within` on a box also held for a zoom link inside it: repaired by narrowing the code to the box's `walk-source` link (`agent/syzygy-3efd.34`, `7fecd81c3`), with a browser test over `zoomInput(true)` that the old selector fails; the paragraph now says only that link counts and a zoom link outlines nothing (D2).
- Finding 2 (blocking), scenario 1 matched no test and D5 said it did: the scenario is restated to the browser test's `walkInput()` draft, and D5 corrected.
- Note 3, the row's revert leaves the status and index lines: no change, the same convention as A-350 (README "Rollback after a veto", step 3).
- Note 4: README now says "the elements a step may name in its figure (version 2.40)".
- Note 5, three SHALLs untested: tests added on `agent/syzygy-3efd.34` (`7fecd81c3`): a coverage failure leaves the member out and check as it was (`walk.test.ts`, a seam like the walk advice's), a walked draft with a `schema` finding carries none, and an inventory check carries none (`inventory.test.ts`).
