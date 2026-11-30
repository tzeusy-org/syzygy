# Version 2.71 semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. No adoption is claimed; this file states exactly what changes so the change is reviewable as one delta (`NORMATIVE-CHANGE-WORKFLOW.md`). Every quoted text and count below was extracted from the bytes by script (a line diff of the requirement block and a word diff of each changed line), not transcribed: `docs/evidence/syzygy-3efd-55/example_premise_delta.py` writes this file.

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). One paragraph added after version 2.66's example-findings paragraph and three scenarios after the scenario "A page the example does not pass through is declared passed by", with five carried lines amended in place (2.66's sentence that left the premise unchecked, the first running-example scenario naming the file two steps cite, and the Case, Oracle and Falsifier lines): check reports one more repair finding of kind `example`, at `$.example.steps[0]`, for a v22 or later draft whose first step names a step's paragraph that cites no test, example or documentation file: a cited path the structure record holds, classed by the record's own rules; a path the record does not hold (absent, excluded by screening, or matched by a secret detector) names none, fail closed. This changes what the text requires: a new check of a v22 or v23 draft whose premise cites only ordinary source, vendored or generated paths now reports that finding and does not proceed to review. The render's re-check does not report it, so a stored draft that passed check still renders; no draft schema, brief version, record member, page, `machine.json` or provider-mode byte changes. Classified before review so a reviewer can contradict it.

## Composition

[Observed] The predecessor is the MODIFIED text in `openspec/changes/dossier-size-coverage/proposed/polaris-generation/spec.md` (dossier size and coverage version 2.70, row A-366, tag `polaris-dossier-size-coverage-v2.70`; sha256 `8be643e4eb9bff3f2a3fc0307136e8f3cffd4310c0db46ad4d404dd717a34119`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`openspec/changes/dossier-example-premise/proposed/polaris-generation/spec.md`, sha256 `e6923546a60b283cf4bd781c4900e0bf86fc4cb9fe5453596febb157e24f11c4`) replaces that text, composed after version 2.70. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is version 2.70's, byte for byte (and 2.69's, which 2.70 carries unchanged).

## Carried unchanged

[Observed] Of the predecessor requirement's 3102 lines, 3097 appear byte for byte and in order in the new text; 5 lines are amended in place, 0 removed and 20 inserted. Below, each edit is one item, so a line edited in several places gives several items (8 items over 5 lines). Of the 448 predecessor scenarios, every one is carried, and one, "The running example's ribbon links its steps across pages", has its WHEN line amended to name the file `e1` and `e2` cite. The new text was built from the predecessor bytes by a script that replaces or inserts only at anchors it asserts occur exactly once (`docs/evidence/syzygy-3efd-55/example_premise_build_spec.py`, which reproduces the spec byte for byte).

## Amended in place

[Observed] The title and preamble (file head, not requirement text) name version 2.71. In the requirement, each changed line, with the displaced words and the words that replace them:

- After "…example's premise, the case it follows;": displaced "whether its citations name"; now "from version 2.71 check tests, by the class of each cited path the structure record holds, that it cites".
- After "…follows; whether its citations name a": displaced "test or"; now "test,".
- After "…name a test or an example": inserted "or a documentation".
- After "…an example file of the project": displaced "is not checked by this version."; now "(below).".
- After "…to v17 and in schema v2.": inserted "For the running example's premise, vary the first step's cited paths over each premise class, each set-apart ground and an ordinary source file, each with its path held by the structure record, excluded by screening, matched by a secret detector, absent from the pinned tree and missing from the citation, with the first step resolved, unresolved and drawing each finding of version 2.66.".
- After "…requirement's words, outside the coverage code.": inserted "For the running example's premise, fix each cited path's expected class and each expected finding as literals written from the requirement's words, outside the check code.".
- After "…count; or a provider-mode byte changes.": inserted "For the running example's premise: a premise citing only ordinary source, vendored or generated paths passes check; a premise citing a test, an example or a documentation file is refused; a path the structure record does not hold names a premise file; the rule reads a body of its own; or the render refuses a draft that passed check under version 2.70 for its premise.".
- After "…resting on sources and citing one": displaced "file;"; now "file, `README.md` for `e1` and `e2`;".

### Version 2.66's deferral, amended

[Observed] Version 2.66 deferred the premise rule to this version by name. Its sentence is amended in place, not removed; the four word changes above that follow "…example's premise, the case it follows;" are this one sentence. Before (version 2.70's text, as written by 2.66):

> The first step states the example's premise, the case it follows; whether its citations name a test or an example file of the project is not checked by this version.

After (this version):

> The first step states the example's premise, the case it follows; from version 2.71 check tests, by the class of each cited path the structure record holds, that it cites a test, an example or a documentation file of the project (below).

## Added

[Observed] 1 paragraph and 3 scenarios are inserted: "The premise cites a test, an example or a documentation file", "A premise whose path the structure record leaves out", "A stored draft whose premise cites ordinary source still renders". Its lines, as inserted:

>
> From version 2.71, for a v22 draft that carries `example` and whose path takes no `schema` finding at or below `$.example`, where `steps[0]` names a step's paragraph and draws none of the findings the paragraph above reports at `$.example.steps[0]`, Syzygy's check SHALL report one repair finding of kind `example` at `$.example.steps[0]`, with the detail `` <block>: the premise, the running example's first step, cites a test, an example or a documentation file of the project ``, `<block>` being the identity `steps[0]` names, where no citation of that paragraph names a premise file. A citation names a premise file where the structure record (version 2.3) holds its `path`, and the record's rules class that path as a test, an example or a documentation file. The record holds a cited path that is a blob at the pinned revision, that screening admits (a blob admitted with some lines withheld among them), and that no secret detector matches, at the path or at any directory above it. The record's rules class a held path by the path alone, at version 1 of each rule: it is set apart by neither `vendored-path` v1 nor `generated-path` v1, and either it matches `tests-path` v1; or it has a directory segment, its basename aside, that is `example`, `examples`, `sample`, `samples`, `demo` or `demos`, the segments rule `server-entry` v1 excludes; or it has more than one segment and a first segment that rule `docs-tree` v1 names (`docs`, `doc` or `documentation`); or it has an extension that rule `language-by-extension` v1 names Markdown (`.md`, `.markdown`), reStructuredText (`.rst`) or AsciiDoc (`.adoc`). A cited path the record does not hold never names a premise file, whatever its name: this is fail closed. That covers a path that names no file at the pinned revision, which check's `path-absent` finding already reports; a path screening excludes, by a denied path, by its content class or by its content; and a path a secret detector matches. A citation that carries no string `path`, which a `schema` finding already reports outside `$.example`, names none either. Beside those findings, the premise finding is still reported where no other citation of that paragraph names a premise file. So a premise may cite `tests/save.c`, `src/note_test.go`, `examples/save/main.c`, `doc/saving.html` or `README.md`, each a blob screening admits, and never only `src/note.c`, `vendor/lib/tests/save.c` or `build/examples/save.c`. The rule reads no body of its own. It takes each cited path's screening outcome from the citation check, and no rule's bytes or version moves: the structure record's `rules` list is unchanged. That the cited file shows the case the premise states is the authoring session's report and the fidelity review's judgement, never a check; this finding tests the path's class alone. It follows every finding of the paragraph above and precedes the identity-screening findings of version 2.57. It is check's alone: the render's re-check of a draft that passed check reports the findings of version 2.66 and never this one, so a stored v22 or v23 draft that passed check before this version still renders the same bytes, while a new check of that draft reports it. Since the finding reads only the draft and the screening outcomes of its cited blobs at the pinned revision, a draft checked under this version cannot gain it between its check and its render. A draft with this finding does not proceed to review until a resubmitted revision passes. No draft schema, brief, check record member, `machine.json`, `dossier.json`, `derived-structure.json` or page byte moves, and the provider mode renders no example.
>
> #### Scenario: The premise cites a test, an example or a documentation file
>
> - **WHEN** the draft of the first running-example scenario has `e1` cite the file `src/note.c` and nothing else, and has no other fault
> - **THEN** check reports, after every finding of version 2.66, exactly one finding of version 2.71, of kind `example` at `$.example.steps[0]`, with the detail `` e1: the premise, the running example's first step, cites a test, an example or a documentation file of the project ``, and the draft does not proceed to review
> - **AND** with `e1` citing instead any one of `tests/save.c`, `src/note_test.go`, `examples/save/main.c`, `doc/saving.html` and `README.md`, or `src/note.c` and `tests/save.c`, check reports no finding of version 2.71; with `e1` citing only `vendor/lib/tests/save.c` or only `build/examples/save.c` it reports that finding; and with the steps `["x9", "e1"]`, `x9` naming no block, it reports the `unresolved-reference` finding of version 2.66 at `$.example.steps[0]` and no finding of version 2.71
>
> #### Scenario: A premise whose path the structure record leaves out
>
> - **WHEN** the draft of the first running-example scenario has `e1` cite only `tests/.env`, a blob a denied-path rule names, and has no other fault; then only `tests/secret.c`, a blob whose body a secret detector matches; then only `tests/gone.c`, which names no file at the pinned revision
> - **THEN** check reports the finding of version 2.71 at `$.example.steps[0]` each time, after the `path-absent` finding at that citation's `path` for `tests/gone.c` and alone for the other two, and never classes a path the record does not hold by its name
> - **AND** with `e1` citing `tests/.env` and `tests/save.c` it reports no finding of version 2.71; and with `e1`'s only citation carrying no `path` it reports a `schema` finding at that citation and the finding of version 2.71
>
> #### Scenario: A stored draft whose premise cites ordinary source still renders
>
> - **WHEN** the v22 draft of the first running-example scenario, its `e1` citing only `src/note.c`, passed check under version 2.70 and its draft layer is in force
> - **THEN** the render under this version re-checks it, reports no finding, and writes every page and `machine.json` byte for byte as version 2.70 writes them
> - **AND** a new check of the same draft under this version reports the finding of version 2.71 at `$.example.steps[0]`, and the provider golden's bytes are unchanged

Every other new sentence is appended to or set inside an existing line and appears above as an amendment.

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Inferred] As `design.md` D4 states: once the code of syzygy-3efd.55 lands, check reports the new finding for a v22 or v23 draft whose premise cites no premise file; a draft whose premise cites one is checked exactly as before. The render's re-check, the brief, the draft schemas, every record, page and `machine.json`, and the provider mode are unchanged byte for byte.
