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
- [Observed] REQ-034 goes from 409 scenarios to 418, and Polaris from 739 to 748.
- [Inferred] Placement: the eight paragraphs follow 2.66's earlier-schemas paragraph, the last paragraph of the latest draft schema, so each schema's paragraphs stay in schema order.

## D2. The state record

- [Inferred] A new record, not a reading of `nodes` and `edges`. The bead asks for "a state member of the figure union with a layout that handles self-loops and back edges". The union (2.5, syzygy-3efd.30) gives each kind its own members; `states` and `transitions` say what the elements are, and a state figure's checks (a transition naming no state, a state no transition meets) are the sequence's checks with its nouns.
- [Inferred] Bounds: 2 to 12 states, as a stack's layers, so the drawing is at most 1248 px high; 1 to 30 transitions, as a sequence's messages.
- [Inferred] The order of states and transitions is presentation, not a claim. A state machine's states have no order of their own; drawing them top to bottom needs one, and the author's is the only one that reads no label. Since the order claims nothing, the figure marks no start or end state; a draft that means to say which state is first says so in a label, which its citations must support. Initial and final pseudo-states are left out (proposal non-goals): each would be a claim with no element to carry its citation.
- [Inferred] `from` and `to` are typed as a message's are, so the identity screen of 2.57 already reads them; `states` and `transitions` are lists of records, never of handles, so the screen reads no new member name.

## D3. The kind table and the aliases

- [Inferred] Which old names alias which records: `lifecycle` and `state-machine`, the two names the brief offered "for states" since schema v7, resolve to the graph record (`nodes`, `edges`, the graph layout). They are the old names for a figure of states, and the new name for one is `state`.
- [Inferred] They alias the graph record, not the state record. The bead's exclusion is "aliases map old names to new records with no change to how old drafts render". Mapping `state-machine` to the state record would refuse every stored `state-machine` diagram (`nodes` is not `states`) or redraw it with another layout, and either moves bytes of a stored draft. Mapping each to the record its drafts already carry moves none. So a stored draft of any schema keeps its findings and bytes, and the state layout draws only a figure whose kind the draft writes as `state`.
- [Inferred] An alias stays a graph kind for every rule: the hero, walks, views, base maps, zoom, regions, figure advice and the figure plan. Narrowing any of these would refuse a stored draft.
- [Inferred] No finding, advisory or advice for writing an alias, in any schema. An advisory in v23 only would move no stored draft's bytes, but it would make a v23 draft that differs from a v22 draft only in its schema line check differently, which 2.64's and 2.66's earlier-schema paragraphs never allow. The brief steers instead (D7).
- [Inferred] The table is named because the bead puts "an alias table" in `draft-schema.ts`: one place in the code says which members a kind takes and which layout draws it, so a later kind or alias is one row. The spec fixes the table's contents, not its code form.

## D4. The state findings

- [Inferred] The sequence's three checks, with its nouns: `figure-kind` for a member the kind does not take; `unresolved-reference` for a `from` or `to` naming no state of its own diagram; `figure-unused` for a state no transition meets, which would draw a box no arrow meets. Their details follow the code's form for a sequence (`` the diagram "run": no state of this diagram has the identity "gone" ``).
- [Inferred] In a v22 or earlier draft, `state` and its two members are `field-version` findings, placed immediately after 2.64's, so every later finding keeps its order.

## D5. The layout

- [Inferred] Its own pure layout, reading identities, references and counts and never a label's width, as every figure kind's does, so its coordinates can be pinned by literal tests.
- [Inferred] States in one column, top to bottom. A transition to the next state is a step, a short arrow in the 48 px gap between boxes. Every other transition, a self-loop, a back edge, a skip forward, or a second step between the same two states, is a lane transition on a vertical line of its own, 20 px from the next, to the right of the boxes. A lane leaves the source box's right side at y + 20 and enters the target's at y + 36, so a self-loop is a 16 px run down its lane and a back edge runs up it.
- [Inferred] Labels: a lane cannot carry a 22-character label beside a line 20 px from the next, so every transition carries a numbered badge on its arrow and its label stands in a key to the right of the lanes, one 40 px row each. So no two badges and no two labels can overlap by construction: step badges stand in distinct gaps, lane badges on distinct lines, key rows one under another. Lines may cross; that is stated.
- [Inferred] W = 434 + 20 L and H = max(104 n, 40 t + 40). W is at least 434, so at 390 px (column 261) the phone form always shows, and at 1440 px (column 966) the drawing shows wherever L is at most 26. A figure with 27 to 30 lane transitions shows its phone form at 1440 too; that is stated, and the form still fits.
- [Inferred] Two transitions that leave or enter one state share that side's line and arrowhead; the badges tell them apart. A shared line in different markings overlaps; the key and the list carry each marking. Stated residual.

## D6. The render, fit, source and machine form

- [Inferred] Everything a sequence figure has, by the same rules: two forms in `figure-forms`, the container query, the stepper phone form with `{from} → {to}` heads, the tally, the list, the source and a `figureStructures` entry with `laidOutPx`. Reusing the sequence's phone form means the stepper's CSS is reused, and figure fit takes the same two branches, so a state figure fits by construction at both widths.
- [Inferred] The declarative source is Mermaid's `stateDiagram-v2`, by position (`s<i>`), with the graph source's class and `classDef` lines, as the swimlane's source writes them.
- [Inferred] The badge and key rules are carried only by a page holding a state figure, so no other page moves a byte.

## D7. Brief v31

- [Inferred] One paragraph after 2.66's running example paragraph, plus one changed phrase: rule 2 said "a `lifecycle` or `state-machine` for states", which would steer a new draft away from the state figure. It now reads "a `state` figure for states and the transitions between them". The new paragraph says the two old names are still accepted and draw as before, so an author editing an older draft is not told to rewrite it.
- [Inferred] The hero paragraph keeps naming `lifecycle` and `state-machine` among the hero's kinds: they are still graph kinds, and a hero is about the project's parts, not its states.

## D8. Exclusions, and bytes

- [Inferred] No hero, no walk, no view, no base map, no zoom, no regions. The lead's brief asked for these exclusions unless argued otherwise, and the argument goes their way:
  - a hero shows the project's main parts and what surrounds them; a state figure shows one part's states;
  - a walk steps through a figure's elements by their boxes in the walk layer (2.40), which reads the graph layout's node boxes; a state layout's boxes would need that layer rebuilt, for a figure whose transitions are already numbered in reading order;
  - views, base maps, zoom and regions are about elements of the model, and a state is not one.
- [Inferred] Byte effect: a v23 draft with a state figure moves its findings, the page holding the figure and `machine.json`; the brief moves to v31. No byte of a v22 or earlier draft moves, a `lifecycle` or `state-machine` diagram renders the same bytes in every schema, and no provider-mode byte moves.

## D9. Scenarios

- [Inferred] Nine, last in the requirement: the layout's literal coordinates for a self-loop and a back edge, and their machine entry; the phone form and source; the two forms in a browser at 1440 and 390 with scripts off; lane numbering with a skip, a second step and a back edge from the last state; the refusals; the earlier schema; the aliases over a stored v20 draft; the exclusions; and brief v31.
