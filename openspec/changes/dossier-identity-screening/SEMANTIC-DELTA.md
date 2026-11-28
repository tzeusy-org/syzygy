# Version 2.57 semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. No adoption is claimed; this file states exactly what changes so the change is reviewable as one delta (`NORMATIVE-CHANGE-WORKFLOW.md`). Every quoted text and count below was extracted from the bytes by script (a line diff of the requirement block and a word diff of each changed line), not transcribed: `docs/evidence/syzygy-3efd-95-spec/identity_screening_delta.py` writes this file.

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). One paragraph and one scenario added, and the last sentence of version 2.56's finding-detail paragraph extended to point to it: check screens every string at an identity member of the submitted draft, whatever its form, `scope` and `sessionId` among them, with the secret detectors; a match or a case screening cannot decide is a `schema` finding with a fixed detail that names no value; no check record, run advice file or report carries such a value; and a finding's location, `blockId` and `citationId` are screened. This changes what the text requires where it was silent: a draft that passed check with a secret-shaped identity now fails. It is the behaviour syzygy-3efd.95 ships (row A-349). No draft schema or brief version moves, and no byte of a draft with no withheld identity. Classified before review so a reviewer can contradict it.

## Composition

[Observed] The predecessor is the MODIFIED text in `openspec/changes/dossier-code-excerpts-errata/proposed/polaris-generation/spec.md` (dossier code excerpts errata version 2.56, row A-348, tag `polaris-dossier-code-excerpts-errata-v2.56`; sha256 `99dc606ae36ac2dc8f59b364adaaaef597610adf43b3ee03874f7a2828159799`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`openspec/changes/dossier-identity-screening/proposed/polaris-generation/spec.md`, sha256 `25ce8f30425615bb625742fab2e7b34343158b18b07f66349b31f6c3253d8e31`) replaces that text, composed after version 2.56. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is version 2.56's, byte for byte.

## Carried unchanged

[Observed] Of the predecessor requirement's 2412 lines, 2411 appear byte for byte and in order in the new text; 1 lines are amended in place, 0 removed and 8 inserted. Below, each edit is one item, so a line edited in several places gives several items (1 items over 1 lines). All 350 predecessor scenarios are carried unchanged. The new text was built from the predecessor bytes by a script that replaces or inserts only at anchors it asserts occur exactly once (`docs/evidence/syzygy-3efd-95-spec/identity_screening_build_spec.py`, which reproduces the spec byte for byte).

## Amended in place

[Observed] The title and preamble (file head, not requirement text) name version 2.57. In the requirement, each changed line, with the displaced words and the words that replace them:

- After "…or report are not screened by": displaced "it."; now "it; from version 2.57 the next paragraph screens the identities, `sessionId` among them, and a finding's `at`, `blockId` and `citationId`.".

## Added

[Observed] 1 paragraph and 1 scenario are inserted: "A secret-shaped identity fails check and no output carries it". Its lines, as inserted:

>
> From version 2.57 check SHALL screen every string at an identity member of the submitted draft, whatever its form, with the secret detectors that screen finding details. An identity member is a member whose name any draft schema types, at some position, as a handle or a list of handles, wherever that name occurs in the submitted draft, and also `scope` and `sessionId`; the string screened is the member's own value or each string item of a list there, at any depth of nesting. A string a detector matches, or one screening cannot decide, SHALL be a `schema` finding at that member's path with the detail `is withheld under source screening: a secret detector matches it, so it cannot be an identity; choose another`, after every other finding, so such a draft does not pass check and no such identity is rendered. The hero's identity is screened before them: where its `figure`, or the `id` of its `omitted` member, is a string a secret detector matches, read as a repository path or as a file's body, check SHALL refuse at stage `screen` with the reason `the hero identity is withheld by screening` before it reports any finding, so no finding, record or report names it. The schema finding a value of another form also draws is reported as before. A value a detector matches that is not a handle (a token followed by a space and a word, say) is also withheld by each of its runs of handle characters that a detector matches alone. No check record, run advice file or check report SHALL carry a withheld value: each occurrence is replaced by `withheld-identity`. A value a detector matches is replaced wherever a string or a member name equals it and wherever it occurs between word boundaries, a word being a run of letters and digits, so a sentence or a composed name that carries it is scrubbed while a word that only contains it, a digest among them, is left as written; a value screening cannot decide is replaced only where a string or a member name equals it. In a finding's `at`, each run of characters between `.`, `[`, `]` and `$` that is not all digits SHALL be screened as a detail's word is, and one screening withholds SHALL read `withheld-member`; the location so written, with each bracketed index written `[]`, SHALL then be screened against the secret detectors, and one that does not pass SHALL read `$`. A draft with no withheld identity and no withheld run in a finding's location writes the bytes it wrote before. A finding's `blockId` or `citationId` that a detector matches, or that screening cannot decide, SHALL be left out. The identities, `blockId` and `citationId` are screened against the secret detectors only, never the bound policy's denied paths: a denied-path word names a file, not a secret value, and an identity asserts no path, so `id_rsa` is an identity like any other. A location's member names are screened against both, as a detail's words are, an unknown member name being text the draft wrote. `syzygy dossier inventory-check` checks an inventory by the same steps, so it runs the same identity screen, finding, scrub and location rules over the submitted inventory, whose root carries `sessionId`, and over the inventory check record and report it writes. A string at a member whose name no draft schema types as a handle is not an identity under this rule; the rules that show it screen it where they show it. A review verdict's `blockIds` and `spanIds`, which `syzygy dossier review-check` records, are not screened by this rule (syzygy-3efd.96).
> #### Scenario: A secret-shaped identity fails check and no output carries it
>
> - **WHEN** a draft that passes check has every string at an identity member, `sessionId` among them and the hero's excepted (a withheld hero identity refuses check before any finding), replaced value by value by a distinct token-shaped value (built as the fixtures build one: the four-character prefix of a GitHub personal access token followed by 36 letters and digits, which a secret detector matches) followed by a space and the word `x`
> - **THEN** check reports a `schema` finding with the detail `is withheld under source screening: a secret detector matches it, so it cannot be an identity; choose another` at exactly each path that held one, `$.sessionId` among them, beside the schema findings the values of no handle form draw, and the draft fails check
> - **AND** none of the values, nor any token alone, appears in the check report, the check record, the run advice file or render's refusal, and render refuses
>

Every other new sentence is appended to or set inside an existing line and appears above as an amendment.

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Inferred] As `design.md` D7 states: the text states the code of syzygy-3efd.95 (`identity-screen.ts`, the location and identity screens in `finding-names.ts`, their wiring in `check.ts`; row A-349), whose tests (`view-level.test.ts`, `finding-names.test.ts`) pin the added scenario. Against main, that code makes a draft with a secret-shaped identity fail and rewrites the record and report where a value is withheld, which A-349 records, and does the same for an inventory and its inventory check record and report; a draft or inventory with no withheld identity and no withheld run in a finding's location writes the bytes it wrote before, and no brief, schema, page or provider-mode byte moves.
