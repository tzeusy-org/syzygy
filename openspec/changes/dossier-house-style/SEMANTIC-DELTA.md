# Version 2.104 semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. No adoption is claimed; this file states exactly what changes so the change is reviewable as one delta (`NORMATIVE-CHANGE-WORKFLOW.md`). Every quoted text and count below was extracted from the bytes by script (a line diff of the requirement block and a word diff of each changed line), not transcribed: `docs/evidence/syzygy-5dhm-36/house_style_delta.py` writes this file.

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). Two paragraphs and three scenarios added after the subsystem-exploration bytes paragraph that version 2.102 added: the house style record (`polaris-dossier-house-style-v1`, twelve weak-and-strong pairs over a made-up project, pinned by digest), and brief v40, which issues schema v31 and carries the house style in place of the voice section and readability guidance v7 (v6 less the rules the pairs teach, with the list remedy folded into rule 6 and remaining rules renumbered 1 to 4). This changes what the brief must say: the voice rules and three readability rules leave the brief and the pairs take their place; historical v1/unmarked runs continue on brief v35, retained v39 and v38 runs remain valid, and no draft schema, finding, record, page, `machine.json` or provider-mode byte changes. Classified before review so a reviewer can contradict it.

## Composition

[Observed] The predecessor is the MODIFIED text in `openspec/changes/dossier-subsystem-exploration/proposed/polaris-generation/spec.md` (dossier subsystem exploration version 2.102, row A-417, tag `polaris-dossier-subsystem-exploration-v2.102`; sha256 `1be3c048aedc6a65bc567755d9b2495e333d2c441bb093ee255291b2c09f554d`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`openspec/changes/dossier-house-style/proposed/polaris-generation/spec.md`, sha256 `268c247e72c75a6e9b3b90f4c982afb692935857474b630d5983560d93b09cfb`) replaces that text, composed after version 2.102 (version 2.103 is held by sibling REQ-033 session-usage-model-label). Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is version 2.102's, byte for byte.

## Carried unchanged

[Observed] Of the predecessor requirement's 4282 lines, 4282 appear byte for byte and in order in the new text; 0 lines are amended in place, 0 removed and 23 inserted. Below, each edit is one item, so a line edited in several places gives several items (0 items over 0 lines). All 607 predecessor scenarios are carried unchanged. The new text was built from the predecessor bytes by a script that replaces or inserts only at anchors it asserts occur exactly once (`docs/evidence/syzygy-5dhm-36/house_style_build_spec.py`, which reproduces the spec byte for byte).

## Amended in place

[Observed] The title and preamble (file head, not requirement text) name version 2.104. In the requirement, each changed line, with the displaced words and the words that replace them:

- None: no line of the requirement is amended; the two paragraphs are new lines.

## Added

[Observed] 2 paragraphs and 3 scenarios are inserted: "Brief v40 teaches house style by example", "The house style is about a project that does not exist", "The house style changes no check". Its lines, as inserted:

>
> From version 2.104, the brief SHALL teach how a dossier reads by example rather than by the voice rules. House style `polaris-dossier-house-style-v1` is a versioned data record in the format `polaris-dossier-house-style/1`, whose encoding, its members `format`, `version`, `project`, `lead` and `pairs` in that order as two-space JSON with one trailing newline, has the SHA-256 digest `2c24593d612f5fc088b6c249ff51b17d7e2f21415f01dd018a0b3b885a38e8f4`. It names a made-up project, carries one lead sentence, and holds twelve pairs, each with an `id` that tags the habit it fixes, a `habit`, a short label of at most four words, the rules of the brief it stands for in `replaces`, a `weak` paragraph that shows the habit, and a `strong` paragraph that shows its fix. The pairs are written from the brief's own rules over a project that does not exist: no pair names a repository the owner's list of owned repositories names, a repository a stored run concerns, or Syzygy, and no pair is taken from a stored run. A change to any byte of the record takes a new house style version, and a brief that carries it a new brief version.
>
> For a first brief on the operator-agent form with the recognized operator question-file v2 binding, brief v40 (`polaris-dossier-brief-v40`) SHALL issue schema `polaris-dossier-local-draft-v31`; it is brief v39 changed only in its version line, its voice section, its readability heading and guidance, and one phrase of its audience sentence. Its voice section, the heading `## Voice`, the sentence under it and the five voice rules, is replaced, in the same place, by the house style as the brief prints it: a heading line that reads "## House style (", the record's `version` in backticks and ")", a blank line, the record's `lead`, a blank line, and one line per pair in the record's order, which reads the pair's number from 1, a full stop and a space, its `habit`, the words " Weak: ", its `weak` paragraph, the words " Strong: " and its `strong` paragraph. Its readability heading names `polaris-dossier-readability-v7` in place of `polaris-dossier-readability-v6`, and readability guidance `polaris-dossier-readability-v7` is `polaris-dossier-readability-v6` without its rule 1 (the reader), its rule 3 (lists) and its rule 4 (code), and without the sentence of its rule 7 that begins "Title a section entry or a deep dive by what it explains" and the space before it; in its rule 6 the words "steps or a diagram" read "steps, a diagram or a short lead block with one child block per item (at most twelve; group more under several lead blocks)"; and its four remaining rules are numbered 1 to 4 in their order. In the audience sentence the brief prints after the declared audience, the words "its readability and voice rules" read "its readability guidance and house style". Every statement above of what brief v39 carries, equals or differs by holds of brief v40 apart from those differences; where this requirement says the brief carries the voice rules, brief v40 carries the house style in their place, and the voice rules above stay the habits the house style teaches. The existing unmarked and v1 historical selection continues to issue brief v35 and schema v27, and a run with an already issued valid brief (including brief v39 and brief v38) preserves and verifies its recorded brief version, schema digest, question binding and effective Pole limit. Brief v40 SHALL hold fewer words, counted as runs of characters that are not white space, than brief v39 for the same run. The success report and the brief record SHALL name brief v40. The house style is brief guidance, open to the rendered-design review and to no mechanical check: a draft is checked and rendered exactly as version 2.102 checks and renders it, the same findings and the same bytes of every page, of `machine.json` and of every record check writes, and the provider mode is unchanged.
> #### Scenario: Brief v40 teaches house style by example
>
> - **WHEN** a local-agent run with the recognized operator question-file v2 binding writes its brief from version 2.104
> - **THEN** the brief is `polaris-dossier-brief-v40`, issuing schema `polaris-dossier-local-draft-v31`, and equals brief v39 for the same run except its version line, the house style section in place of the voice section, and its readability heading, which names `polaris-dossier-readability-v7`, its readability guidance and its audience sentence
> - **AND** it carries the twelve pairs of `polaris-dossier-house-style-v1`, numbered 1 to 12, and none of the five voice rules, the readability rules on the reader, lists and code, or the readability sentence on titles
> - **AND** it holds fewer words than brief v39 for the same run, and the success report and the brief record name brief v40; historical v1 or unmarked runs continue to issue brief v35 and retained brief v39 and v38 runs stay valid
>
> #### Scenario: The house style is about a project that does not exist
>
> - **WHEN** house style `polaris-dossier-house-style-v1` is read
> - **THEN** its encoding has the digest `2c24593d612f5fc088b6c249ff51b17d7e2f21415f01dd018a0b3b885a38e8f4`, and it holds twelve pairs with twelve distinct `id` values, each with a `weak` paragraph that differs from its `strong` one
> - **AND** none of its texts names, as whole words in any case, Syzygy, a repository of the owner's list or the repository a stored run concerns
>
> #### Scenario: The house style changes no check
>
> - **WHEN** a local-agent draft is checked and rendered from version 2.104
> - **THEN** its findings, its check records, its pages and `machine.json` are byte for byte those of version 2.102
> - **AND** the provider golden's bytes are unchanged
>

Every other new sentence is appended to or set inside an existing line and appears above as an amendment.

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Observed] The code of syzygy-5dhm.36 adds the house style record (`packages/polaris-dossier/src/house-style.ts` and `house-style/v1.json`) and wires brief v40 (`polaris-dossier-brief-v40`, issuing schema v31) and readability guidance v7 (`polaris-dossier-readability-v7`) into `packages/polaris-dossier/src/brief.ts`, `pillars.ts`, `audience.ts` and `reverify.ts`. For the standard fixture run, brief v39 holds 10,156 words (61,727 bytes) and brief v40 holds 10,125 words (61,636 bytes): 31 words (91 bytes) shorter. Historical brief v35 stays 9,311 words (56,256 bytes, byte-identical), and no draft schema, finding, check record, rendered page, `machine.json` or provider-mode golden byte moves.
