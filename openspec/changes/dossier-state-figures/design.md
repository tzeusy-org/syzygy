# Design — state figures (version 2.67)

[Inferred] This is version 2.67 of REQ-polaris-generation-034, for syzygy-3efd.63 (pursuit 2026-11-21, Q6 S5).

- It was drafted on `agent/syzygy-3efd.63-spec` over running example 2.66 (`dossier-running-example`, row A-359), as landed on main by #1079 at `5e9cc5672`.
- Its code goes on `agent/syzygy-3efd.63`, on the chain of the 2.66 code (`agent/syzygy-3efd.54`, schema v22), and lands after it.

## D1. The version label, the predecessor and the numbers

- [Observed] On 2026-11-29 a sweep of the 485 origin refs (every `refs/remotes/origin/*` but `HEAD`) found no spec preamble "Candidate version 2.67", 2.68 or 2.69 under `openspec/`, and no `polaris-dossier-local-draft-v23` under `packages/` or `openspec/`. On main the REQ-034 versions in use run to 2.66, with 2.80 taken by salience; 2.83 is claimed by an open branch (`agent/syzygy-5dhm.35`).
  - So this change takes 2.67, draft schema v23 and brief v31 (2.66 took v22 and v30, which its code will define).
- [Observed] The highest adoption row on any origin ref is A-361 (`agent/syzygy-5dhm.35`); main ends at A-360. This change takes A-362.
- [Observed] The predecessor, running example 2.66 as on main at `5e9cc5672`, hashes to `f4f5a281856155e70aeb003afec687a1f0d310fa4a6d4e6166a79a7f7b074251`. If 2.66 is rebound, this version is rebound the same way: the build script's four predecessor constants, the delta script's `PRED`, the checker's subjects digest, binding and delta, and the counter's chain.
- [Inferred] Where the 2.65 or 2.66 code uses `polaris-dossier-local-draft-v23` as an unsupported-schema value in a test, this version's code moves that value to v24 once v23 is defined, as each earlier schema's code did.
- [Observed] REQ-034 goes from 409 scenarios to 420, and Polaris from 739 to 750.
- [Inferred] Landing risk: 2.83 (`agent/syzygy-5dhm.35`, row A-361) also builds over the REQ-034 chain. If it lands first, this package is rebound in the five places above, and the identifier sweep is run again at landing. The package lands by a merge commit, so the commits row A-362 names stay reachable and the row's `git revert -m 1` form applies (README, rollback).
- [Inferred] Placement: the eight paragraphs follow 2.66's earlier-schemas paragraph, the last paragraph of the latest draft schema, so each schema's paragraphs stay in schema order.

## D2. The state record

- [Inferred] A new record, not a reading of `nodes` and `edges`. The bead asks for "a state member of the figure union with a layout that handles self-loops and back edges". The union (2.5, syzygy-3efd.30) gives each kind its own members; `states` and `transitions` say what the elements are, and a state figure's checks (a transition naming no state, a state no transition meets) are the sequence's checks with its nouns.
- [Inferred] Bounds: 2 to 12 states, as a stack's layers, so the drawing is at most 1248 px high; 1 to 30 transitions, as a sequence's messages.
- [Inferred] The order of states and transitions is presentation, not a claim. A state machine's states have no order of their own; drawing them top to bottom needs one, and the author's is the only one that reads no label. Since the order claims nothing, the figure marks no start or end state; a draft that means to say which state is first says so in a label, which its citations must support. Initial and final pseudo-states are left out (proposal non-goals): each would be a claim with no element to carry its citation.
- [Inferred] `from` and `to` are typed as a message's are, so the identity screen of 2.57 already reads them; `states` and `transitions` are lists of records, never of handles, so the screen reads no new member name.

## D3. Each kind's record, and the old names

- [Inferred] Which old names take which records: `lifecycle` and `state-machine`, the two names the brief offered "for states" since schema v7, keep the graph record (`nodes`, `edges`, the graph layout). They are the old names for a figure of states, and the new name for one is `state`.
- [Inferred] This departs from the bead's wording, openly. The bead asks for "aliases" that "map old names to new records". Here the old names map to the record they already take, and no behaviour tells an old name from `flow`. So the spec does not call them aliases: it calls them graph kinds, kept unchanged, and the old names for a figure of states. The word alias stays only where the bead is quoted. Row A-362's why column records the departure.
- [Inferred] They keep the graph record, not the state record. The bead's exclusion is "aliases map old names to new records with no change to how old drafts render". Mapping `state-machine` to the state record would refuse every stored `state-machine` diagram (`nodes` is not `states`) or redraw it with another layout, and either moves bytes of a stored draft. Mapping each to the record its drafts already carry moves none. So a stored draft of any schema keeps its findings and bytes, and the state layout draws only a figure whose kind the draft writes as `state`.
- [Inferred] An old name stays a graph kind for every rule: the hero, walks, views, base maps, zoom, regions, figure advice and the figure plan. Narrowing any of these would refuse a stored draft.
- [Inferred] No finding, advisory or advice for writing an old name, in any schema. An advisory in v23 only would move no stored draft's bytes, but it would make a v23 draft that differs from a v22 draft only in its schema line check differently, which 2.64's and 2.66's earlier-schema paragraphs never allow. The brief steers instead (D7).
- [Inferred] Code guidance, not spec: the bead puts "an alias table" in `draft-schema.ts`. One place in the dossier code should say which members a kind takes and which layout draws it, so a later kind is one row. Today the kind list lives in `polaris-generation-core/src/draft-model.ts` and again in `check-derive.ts`. The spec states each kind's record and no code structure (CC-SPEC-7), and the provider stages' closed schema keeps its own kind list, which gains no kind.

## D4. The state findings

- [Inferred] The sequence's three checks, with its nouns: `figure-kind` for a member the kind does not take; `unresolved-reference` for a `from` or `to` naming no state of its own diagram; `figure-unused` for a state no transition meets, which would draw a box no arrow meets. Their details follow the code's form for a sequence (`` the diagram "run": no state of this diagram has the identity "gone" ``).
- [Inferred] In a v22 or earlier draft, `state` and its two members are `field-version` findings, placed immediately after 2.64's, so every later finding keeps its order.

## D5. The layout

- [Inferred] Its own pure layout, reading identities, references and counts and never a label's width, as every figure kind's does, so its coordinates can be pinned by literal tests.
- [Inferred] States in one column, top to bottom. A transition to the next state is a step, a short arrow in the 48 px gap between boxes. Every other transition, a self-loop, a back edge, a skip forward, or a second step between the same two states, is a lane transition on a vertical line of its own, 20 px from the next, to the right of the boxes. A lane leaves the source box's right side at y + 20 and enters the target's at y + 36, so a self-loop is a 16 px run down its lane and a back edge runs up it.
- [Inferred] Labels: a lane cannot carry a 22-character label beside a line 20 px from the next, so every transition carries a numbered badge on its arrow and its label stands in a key to the right of the lanes, one 40 px row each. So no two badges and no two labels can overlap by construction: step badges stand in distinct gaps, lane badges on distinct lines, key rows one under another. Lines may cross; that is stated.
- [Inferred] W = 464 + 20 L and H = max(104 n, 40 t + 40). The key's label room is W - (K + 26) = 214 px. A key line is at most 24 characters: 22 wrapped, or 21 and `…`, and then ` ?` for an Unknown transition. At the code's 7.9 px per character of figure text that is 190 px, with 24 px to spare, so the one mark that says a transition is Unknown is never clipped at the SVG's edge. Figure fit cannot catch that clipping, since it takes D = W.
- [Inferred] W is at least 464, so at 390 px (column 261) the phone form always shows, and at 1440 px (column 966) the drawing shows wherever L is at most 25. A figure with 26 to 30 lane transitions shows its phone form at 1440 too; that is stated, and the form still fits.
- [Inferred] Badge overlap, stated rather than moved. A lane badge is centred at y = 52 + 52 (a + b). Where a + b is even it is level with state (a + b) / 2, so it covers the legs of higher lanes at that state's side, and a self-loop's badge covers its own 16 px run. Moving the badges into the gaps between boxes would take a self-loop's badge off its line. Every covered line is still told apart by its lane, its badge and its key row. No badge covers a box, a label, an arrowhead or another badge.
- [Inferred] The key carries the marking as the drawing does: an Unknown transition's key line ends ` ?`, both of a transition's badges take its line style, a withheld element shows Syzygy's words in its box or key row, and each box and key row has a `<title>`, as a graph box does.
- [Inferred] Two transitions that leave or enter one state share that side's line and arrowhead; the badges tell them apart. A shared line in different markings overlaps; the key and the list carry each marking. Stated residual.

## D6. The render, fit, source and machine form

- [Inferred] Everything a sequence figure has, by the same rules: two forms in `figure-forms`, the container query, the stepper phone form with `{from} → {to}` heads, the tally, the list, the source and a `figureStructures` entry with `laidOutPx`. Reusing the sequence's phone form means the stepper's CSS is reused, and figure fit takes the same two branches, so a state figure fits by construction at both widths.
- [Inferred] The declarative source is Mermaid's `stateDiagram-v2`, by position (`s<i>`), with the graph source's class and `classDef` lines, as the swimlane's source writes them.
- [Inferred] Where the width rules go. On main the stepper's container queries are one rule per sequence width (`figureFormWidths`), and the containment has its own list. A state figure's width W is outside both lists, so a page holding one carries one more rule per W it draws, after the stepper's rules. No other page carries those rules or the badge and key rules, so sequence, swimlane and containment pages keep their bytes; a scenario pins that.
- [Inferred] Print adds no rule. The container query decides the printed form at the printed column's width, and either form fits.

## D7. Brief v31

- [Inferred] Readability guidance moves from v5 to v6 for brief v31. Rule 2 is part of `READABILITY_GUIDANCE`, which the brief prints under its versioned heading, so a changed rule under the old identifier would let one identity name two texts. Briefs v10 to v30 keep their readability heading and text byte for byte, so the code forks the guidance by brief version, and the v10 golden is unchanged.
- [Inferred] One paragraph after 2.66's running example paragraph, plus one changed phrase: rule 2 said "a `lifecycle` or `state-machine` for states", which would steer a new draft away from the state figure. It now reads "a `state` figure for states and the transitions between them". The new paragraph says the two old names are still accepted and draw as before, so an author editing an older draft is not told to rewrite it.
- [Inferred] The hero paragraph keeps naming `lifecycle` and `state-machine` among the hero's kinds: they are still graph kinds, and a hero is about the project's parts, not its states.

## D8. Exclusions, and bytes

- [Inferred] No hero, no walk, no view, no base map, no zoom, no regions. The lead's brief asked for these exclusions unless argued otherwise, and the argument goes their way:
  - a hero shows the project's main parts and what surrounds them; a state figure shows one part's states;
  - a walk steps through a figure's elements by their boxes in the walk layer (2.40), which reads the graph layout's node boxes; a state layout's boxes would need that layer rebuilt, for a figure whose transitions are already numbered in reading order;
  - views, base maps, zoom and regions are about elements of the model, and a state is not one.
- [Inferred] Byte effect: a v23 draft with a state figure moves its findings, the page holding the figure and `machine.json`; the brief moves to v31. No byte of a v22 or earlier draft moves, a `lifecycle` or `state-machine` diagram renders the same bytes in every schema, and no provider-mode byte moves.

## D9. Scenarios

- [Inferred] Eleven, last in the requirement: the layout's literal coordinates for a self-loop and a back edge, and their machine entry; the phone form and source; the two forms in a browser at 1440 and 390 with scripts off; lane numbering with a skip, a second step and a back edge from the last state; the refusals, in order; the earlier schema; the old names over a stored v20 draft; the exclusions; brief v31; the width rules on a state page only; and an Unknown transition's 22-character key line, with a withheld state.

## Review

[Observed] One fresh-context review, `R-STATEFIG-SPEC-1` (raw byte-identical at `docs/reviews/syzygy-3efd-63/R-STATEFIG-SPEC-1-RAW.md`), read the package at `f28b1c446` (spec sha256 `0c0f6a5e744f166221d7bd794dfa5efbd8b17e350e4e0529e5c3fda1de3d4f46`) and said `REVISE`: 5 blocking findings and 9 notes. Every finding is repaired in one round, below; the rebuilt spec adds two scenarios, so REQ-034 goes to 420 and Polaris to 750. No confirmation round is run (D10).

| # | Kind | Finding | Disposition |
|---|---|---|---|
| 1 | Blocking | The render does not say where the per-width stepper rules for W = 464 + 20 L go | Repaired: a page holding a state figure carries the stepper's rules a sequence page carries and, after them, one width rule per W it draws, in increasing order of W; no other page carries them or the badge and key rules, and containment drops out of the "as by" clause. A new scenario pins the rule on the state page and its absence from a v22 sequence page, whose bytes stay 2.66's (D6) |
| 2 | Blocking | The key's 184 px can clip the ` ?` of a 22-character Unknown label | Repaired: W = 464 + 20 L, so a key line has 214 px for at most 24 characters (190 px at 7.9 px each); the bound at 1440 becomes L at most 25, and the literals move (474 to 504, 494 to 524). A new scenario gives an Unknown transition a 22-character label and pins its key line `Tick of the clock once ?` (D5) |
| 3 | Blocking | "each line indented two spaces" contradicts the unindented header in the scenario | Repaired: "indented two spaces for each level it is nested", the header at level 0 and every other line, `class` and `classDef` among them, at level 1; the scenario gives both `classDef` lines literally |
| 4 | Blocking | Brief v31 changes readability rule 2 under the unchanged `polaris-dossier-readability-v5` | Repaired: brief v31 prints `polaris-dossier-readability-v6`, a fifth difference, v6 being v5 with only that rule's words changed; briefs v10 to v30 print their readability heading and text as 2.66 does, so the v10 golden is unchanged. The brief scenario pins both (D7) |
| 5 | Blocking | The proposal misquotes the bead's exclusion, dropping "new" | Repaired: quoted exactly, with a bullet saying the package departs from it and why (D3) |
| 6 | Note | "Alias" is a relabelling with no behaviour | Repaired: the spec calls `lifecycle` and `state-machine` graph kinds, kept unchanged, the old names for a figure of states; "alias" survives only in quoting the bead; D3 and row A-362 record the departure |
| 7 | Note | "The kind table is the code's single source" prescribes code structure | Repaired: removed from the spec; the spec states each kind's record, and D3 holds the code guidance, noting that the provider schema's kind list is not that place |
| 8 | Note | A lane badge level with a state covers other lines | Stated rather than moved: the layout paragraph names the one case (a + b even, and a self-loop's own run) and that no badge covers a box, label, arrowhead or badge; a proposal residual and D5 say why the badges stay on their lines |
| 9 | Note | The key's Unknown and withheld markings, line styles and titles are unstated | Repaired: an Unknown key line ends ` ?`, a withheld element shows Syzygy's words in its box or key row, both badges take the marking's line style, and each box and key row has a `<title>`; the new Unknown scenario pins the key, the stepper item, the tally and `data-depth="1"`, with a withheld state |
| 10 | Note | The refusal scenario does not pin the order | Repaired: "in this order", the flow's `figure-kind` first with its detail, then the `unresolved-reference` and `figure-unused` findings, as `figureKindFindings` precedes the per-diagram reference findings |
| 11 | Note | `index.html` holds only when the draft has no `poles` | Repaired: the first scenario's draft has no `poles` |
| 12 | Note | Two refusal paths were not literal | Repaired: `$.diagrams[1].states` and `$.diagrams[0].view`, each with its detail |
| 13 | Note | Print is unspecified | Repaired: print adds no rule; the container query picks the printed form; a proposal residual (D6) |
| 14 | Note | 2.83 rebind risk, and the row's commit under a rebase-merge | Repaired: D1 names the 2.83 risk and the re-run sweep at landing; the README's rollback says to land by a merge commit, which keeps the row's commits reachable and its `git revert -m 1` form valid |
