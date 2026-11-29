# Version 2.68 semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. No adoption is claimed; this file states exactly what changes so the change is reviewable as one delta (`NORMATIVE-CHANGE-WORKFLOW.md`). Every quoted text and count below was extracted from the bytes by script (a line diff of the requirement block and a word diff of each changed line), not transcribed: `docs/evidence/syzygy-3efd-63/state_figure_errata_delta.py` writes this file.

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). An erratum of seven wordings, named as errata over the state figures of version 2.67 (six) and the running example of version 2.66 (one), each corrected to what the requirement already requires elsewhere and the code does: in a draft that takes the model of version 2.24 (schema v12, and v14 or later; v13 takes none) a graph kind's record is a `view`, so the kind table names the graph record by its layout and its two forms, the state record carries its members in place of a graph kind's record, the brief v31 paragraph's last sentence says the old names "draw as a graph, as before", and the two scenario details that named `nodes` and `edges` name `view`; the old-names scenario names the three files in which a v23 copy differs from a v20 draft, because a schema-v21 or later draft asks for reading depth (version 2.65); and 2.66's statement of a v22 draft with no example and no analogy names the analogy's halves in the packet's list of claims, as 2.66's analogy paragraph requires. No draft schema, brief version, finding, check record, `machine.json` member, page byte, scenario count or migration moves; brief v31 is not yet issued on the default branch, so its paragraph is corrected before any brief carries it. Classified before review so a reviewer can contradict it.

## Composition

[Observed] The predecessor is the MODIFIED text in `openspec/changes/dossier-top-unit-coverage/proposed/polaris-generation/spec.md` (dossier top-unit coverage version 2.84, row A-363, tag `polaris-dossier-top-unit-coverage-v2.84`; sha256 `ae5dd4dc1846aa9ff8c0bb1595eacc32bf5e9b074bec5ca0da9b6f07bb9cbebe`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`openspec/changes/dossier-state-figures-errata/proposed/polaris-generation/spec.md`, sha256 `85c377d851c1588e6c9ece9c815d32c5d231c2921f935c389ec40f45f6a7faa6`) replaces that text, composed after version 2.84. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is version 2.84's, byte for byte.

## Carried unchanged

[Observed] Of the predecessor requirement's 2989 lines, 2981 appear byte for byte and in order in the new text; 8 lines are amended in place, 0 removed and 0 inserted. Below, each edit is one item, so a line edited in several places gives several items (11 items over 8 lines). All 432 predecessor scenarios are carried unchanged. The new text was built from the predecessor bytes by a script that replaces or inserts only at anchors it asserts occur exactly once (`docs/evidence/syzygy-3efd-63/state_figure_errata_build_spec.py`, which reproduces the spec byte for byte).

## Amended in place

[Observed] The title and preamble (file head, not requirement text) name version 2.68. In the requirement, each changed line, with the displaced words and the words that replace them:

- After "…that names the draft's schema or": displaced "digest and"; now "digest,".
- After "…or digest and the packet's analogy": inserted "sentence, and the words naming an analogy's likeness and limit in the packet's list of the claims a presentation element carries, both of which the packet of every v22 draft carries; such a draft carries no `example.passesBy`, so its packet carries no pass-by".
- After "…its own members in place of": displaced "`nodes` and `edges`,"; now "a graph kind's record,".
- After "…by one layout. The graph record,": displaced "`nodes` and `edges`"; now "".
- After "…`edges` drawn by the graph layout,": inserted "a `view` of the system model in a draft that takes the model of version 2.24 (schema v12, and v14 or later) and `nodes` and `edges` in any other,".
- After "…still accepted and draw as a": displaced "graph of `nodes` and `edges`,"; now "graph,".
- After "…kind `flow`, carries `transitions` beside its": displaced "`nodes` and `edges`,"; now "`view`,".
- After "…diagram "map": a flow diagram takes": displaced "`nodes` and `edges`,"; now "`view`,".
- After "…draft takes no finding and renders": displaced "those"; now "every file the v20 draft renders, byte for byte, but `index.html`, `size-report.html` and `size-report.json`, which differ because a draft of schema v21 or later asks for reading depth (version 2.65), so its overview wraps its parts at their depths; each diagram's own figure is the same".
- After "…no finding and renders those bytes": displaced "apart from any byte that names the draft's schema or digest"; now "in both".
- After "…diagram "machine": a state-machine diagram takes": displaced "`nodes` and `edges`,"; now "`view`,".

## Added

[Observed] 0 paragraphs and 0 scenarios are inserted. Every new sentence is set inside an existing line and appears above as an amendment.

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Inferred] As `design.md` D5 states: the brief v31 paragraph's last sentence, which the code of syzygy-3efd.63 issues, now ends "draw as a graph, as before."; brief v31 is on no default branch yet, so no issued brief byte changes. No finding, check record, `machine.json`, `dossier.json`, page, record or provider-mode byte moves: the code already checks a v23 flow or state-machine diagram against `view` and a state figure against its own members, the finding details already say "takes `view`", the v23 copy of a v20 draft already differs only in the three files named, and the packet already names the analogy's halves for every v22 draft.
