# Version 2.83 semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. No adoption is claimed; this file states exactly what changes so the change is reviewable as one delta (`NORMATIVE-CHANGE-WORKFLOW.md`). Every quoted text and count below was extracted from the bytes by script (a line diff of the requirement block and a word diff of each changed line), not transcribed: `docs/evidence/syzygy-5dhm-35/claim_ledger_delta.py` writes this file.

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). Two paragraphs and four scenarios added after the reading depth of version 2.65: the claim ledger of a draft revision (its containers, claim atoms, quotation atoms, figure elements and code excerpts), and the comparison of two revisions' ledgers with what it reports and what it cannot see, and that no command runs it in this version. This changes what the text requires where it was silent: check gains a pure comparison; no draft schema, brief, finding, record, page or `machine.json` byte changes. Classified before review so a reviewer can contradict it.

## Composition

[Observed] The predecessor is the MODIFIED text in `openspec/changes/dossier-reading-depth/proposed/polaris-generation/spec.md` (dossier reading depth version 2.65, row A-358, tag `polaris-dossier-reading-depth-v2.65`; sha256 `7ba83873a0867594cae74564b28760e222a946d78a13b77a83d06f4e5789f06f`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`openspec/changes/dossier-claim-ledger-equality/proposed/polaris-generation/spec.md`, sha256 `abbc58c2876fe656d342cf92f66e1883bbce4effc6a0209928b4107136121edf`) replaces that text, composed after version 2.65. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is version 2.65's, byte for byte.

## Carried unchanged

[Observed] Of the predecessor requirement's 2711 lines, 2711 appear byte for byte and in order in the new text; 0 lines are amended in place, 0 removed and 27 inserted. Below, each edit is one item, so a line edited in several places gives several items (0 items over 0 lines). All 392 predecessor scenarios are carried unchanged. The new text was built from the predecessor bytes by a script that replaces or inserts only at anchors it asserts occur exactly once (`docs/evidence/syzygy-5dhm-35/claim_ledger_build_spec.py`, which reproduces the spec byte for byte).

## Amended in place

[Observed] The title and preamble (file head, not requirement text) name version 2.83. In the requirement, each changed line, with the displaced words and the words that replace them:

- None: no line of the requirement is amended; the two paragraphs are new lines.

## Added

[Observed] 2 paragraphs and 4 scenarios are inserted: "A change of how claims read compares equal", "Each change to what a claim claims is reported", "The comparison reads only the two drafts", "Nothing runs the comparison yet". Its lines, as inserted:

>
> From version 2.83, Syzygy's check SHALL be able to compare two revisions of one draft by their claim ledgers, so that a session that edits a draft which passed check may change how its claims read and never what they claim. The claim ledger of a revision is read from the draft alone, with no repository, network or model: it reads the claim blocks check reads for every other rule (the introduction, a declared hero omission, the blocks of each section's and deep dive's `paragraphs` with their children and the claims of their rich elements, each subsection's answer and paragraphs, each task-route step and each understanding item), and assigns each to its container: the introduction, the hero omission, each section and each deep dive by its `id` (a subsection's blocks are its section's), each task route by its `id`, and each understanding item by its name. For each container the ledger holds a set of claim atoms and a set of quotation atoms. A claim atom is one citation of one block, the citation being the citation record without its `id`, with the block's marking: its label, its basis with the sorted identifiers of `executionIds`, whether it carries the judgement mark, and its Unknown reason; a block that cites nothing gives one claim atom with no citation. A quotation atom is one quotation of a block, as check pairs it with `quotations`: its quoted text, or the place of a quotation never closed, with the citation record it names without its `id`, or the name where it names no citation of its block. For the whole draft the ledger also holds, each with its count, every record carrying `epistemic` wherever it stands, every figure of `diagrams` whole, the hero's `figure` member, and every element of kind `code` without its `id` and `language`.
>
> Two revisions SHALL compare equal exactly when, in every container, both hold the same citations, each with the same set of markings, and the same quotation atoms, and the draft holds the same figure elements and code excerpts with the same counts. Every difference SHALL be reported, in order of container, then citation, then field: a citation one revision's container holds and the other's does not, named added or removed with the markings it carries; a citation whose set of markings differs, named by each of `label`, `basis`, `judgement` and `unknown` whose set of values differs, with both sets, or, where no one member's set differs and the markings still differ, as `marking`; the quotation atoms one revision's container holds and the other's does not, as `quotation`; and the figure elements and code excerpts that differ in count, as `figure` and `excerpt`. So a rewording of a block's prose outside its quotations, a renamed block or citation identity, a reordering of blocks within a container, a merge of two blocks of one container into one that carries both citation lists, and the split of one block into two that carry its citations between them compare equal; and a citation added, dropped or changed in its path or lines, a label, basis, judgement mark or Unknown reason changed, a quoted character changed or a quotation named to another citation, a claim moved to another container, and any change to a figure element or code excerpt are each reported. The ledger compares evidence and marking, never meaning: a rewording that changes what a block asserts while keeping its citations and markings, and the removal of a block whose every atom another block of the same container carries, compare equal, and the fidelity review judges them. In this version no command, step or record runs the comparison: check's findings, its records, the rendered pages, `machine.json` and the brief are exactly those of version 2.65, and the provider mode is unchanged.
> #### Scenario: A change of how claims read compares equal
>
> - **WHEN** a draft passes check whose section `s1` holds Inferred blocks `p1`, citing `src/a.c` lines 2 to 3 with one quotation from it, and `p2`, citing `docs/b.md` line 2, and a second revision differs from it only in that `p1`'s prose outside its quotation is reworded, `p1` and `p2` swap places, `p1`'s `id` and its citation's `id` are renamed and its `quotations` names the renamed citation
> - **THEN** the comparison of the two revisions reports no difference
> - **AND** a third revision in which `p2` is merged into `p1`, one block carrying both citations and `p1`'s quotation, and a fourth in which a block citing two ranges is split into two blocks citing one each, each compare equal to the revision before the change
>
> #### Scenario: Each change to what a claim claims is reported
>
> - **WHEN** the draft of the first comparison scenario is compared with revisions that each make one change: `p2`'s citation ends at line 3; `p2` is labelled Unknown; `p2` carries the judgement mark; an Unknown block of `s1` names another reason; an execution claim of `s1` names another command; one character inside `p1`'s quotation changes; a node label of a figure changes; and a code excerpt's citation ends one line later
> - **THEN** each comparison reports at least one difference, in field `citation`, `label`, `judgement`, `unknown`, `basis`, `quotation`, `figure` and `excerpt` respectively, the first naming the citation removed and the citation added, and the second `label` changed from `inferred` to `unknown` for `p2`'s citation
> - **AND** the comparison of a revision that moves `p2` to section `s2` reports its citation removed from `s1` and added to `s2`
>
> #### Scenario: The comparison reads only the two drafts
>
> - **WHEN** the claim ledgers of two revisions are compared
> - **THEN** the comparison reads no file, repository, network or model, and the same two revisions give the same differences in the same order every time
>
> #### Scenario: Nothing runs the comparison yet
>
> - **WHEN** a local-agent run is checked and rendered from version 2.83
> - **THEN** its findings, its check records, its pages, `machine.json` and its brief are byte for byte those of version 2.65
> - **AND** the provider golden's bytes are unchanged
>

Every other new sentence is appended to or set inside an existing line and appears above as an amendment.

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Inferred] As `design.md` D6 states: the code of syzygy-5dhm.35, in the same commit, adds `claim-ledger.ts` to `packages/polaris-dossier` and re-exports it from `check.ts`. No command, step or record calls it, so against 2.65's code no finding, check record, page, `machine.json` or brief byte moves, and no provider-mode byte moves.
