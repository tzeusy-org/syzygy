# Version 2.83 semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. No adoption is claimed; this file states exactly what changes so the change is reviewable as one delta (`NORMATIVE-CHANGE-WORKFLOW.md`). Every quoted text and count below was extracted from the bytes by script (a line diff of the requirement block and a word diff of each changed line), not transcribed: `docs/evidence/syzygy-5dhm-35/claim_ledger_delta.py` writes this file.

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). Two paragraphs and five scenarios added after the earlier-schemas paragraph of the running example, version 2.66: the claim ledger of a draft revision (its containers, claim atoms, uncited Unknown and judgement counts, quotation atoms, and its counted figure elements, code excerpts, dispositions, unresolved entries, clarifications and running example, an analogy's likeness and limit read as claim blocks), and the comparison of two revisions' ledgers with what it reports and what it cannot see, and that no command runs it in this version. This changes what the text requires where it was silent: check gains a pure comparison; no draft schema, brief, finding, record, page or `machine.json` byte changes. Classified before review so a reviewer can contradict it.

## Composition

[Observed] The predecessor is the MODIFIED text in `openspec/changes/dossier-running-example/proposed/polaris-generation/spec.md` (dossier running example version 2.66, row A-359, tag `polaris-dossier-running-example-v2.66`; sha256 `f4f5a281856155e70aeb003afec687a1f0d310fa4a6d4e6166a79a7f7b074251`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`openspec/changes/dossier-claim-ledger-equality/proposed/polaris-generation/spec.md`, sha256 `eaddce70ea2bfb4fa63c02dddf50a780615105f62921432a3b6bbd13e6be4fb8`) replaces that text, composed after version 2.66. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is version 2.66's, byte for byte.

## Carried unchanged

[Observed] Of the predecessor requirement's 2831 lines, 2831 appear byte for byte and in order in the new text; 0 lines are amended in place, 0 removed and 34 inserted. Below, each edit is one item, so a line edited in several places gives several items (0 items over 0 lines). All 409 predecessor scenarios are carried unchanged. The new text was built from the predecessor bytes by a script that replaces or inserts only at anchors it asserts occur exactly once (`docs/evidence/syzygy-5dhm-35/claim_ledger_build_spec.py`, which reproduces the spec byte for byte).

## Amended in place

[Observed] The title and preamble (file head, not requirement text) name version 2.83. In the requirement, each changed line, with the displaced words and the words that replace them:

- None: no line of the requirement is amended; the two paragraphs are new lines.

## Added

[Observed] 2 paragraphs and 5 scenarios are inserted: "A change of how claims read compares equal", "Each change to what a claim claims is reported", "The comparison reads only the two drafts", "The ledger reads an analogy and the running example", "Nothing runs the comparison yet". Its lines, as inserted:

>
> From version 2.83, Syzygy's check SHALL be able to compare two revisions of one draft by their claim ledgers, so that a session that edits a draft which passed check may change how its claims read and never what they claim. The claim ledger of a revision is read from the draft alone, with no repository, network or model. It reads the claim blocks check reads for every other rule (the introduction, a declared hero omission, the blocks of each section's and deep dive's `paragraphs` with their children and the claims of their rich elements, each subsection's answer and paragraphs, each task-route step and each understanding item), and the likeness and the limit of every analogy wherever it stands, each read once, and assigns each to its container: each section, deep dive and task route by its `id` (a subsection's blocks are its section's), each understanding item by its name, and every other member of the draft by its own name, so the introduction and the hero are each a container. For each container the ledger holds a set of claim atoms and a set of quotation atoms. A claim atom is one citation of one block, the citation being the citation record without its `id`, with the block's marking: its label, its basis with the sorted identifiers of `executionIds`, whether it carries the judgement mark, and its Unknown reason; a block that cites nothing gives one claim atom with no citation, and the ledger also counts, per marking, the blocks that cite nothing and are labelled Unknown or carry the judgement mark. A quotation atom is one quotation of a block, as check pairs it with `quotations`: its quoted text, or the place of a quotation never closed, with the citation record it names without its `id`, or the name where it names no citation of its block. The ledger also counts, each in the container it stands in and with every citation record's `id` left out: every record carrying `epistemic` and every figure of `diagrams` whole, and the hero's `figure` member, as figure elements; every element of kind `code` without its `id` and `language`, as code excerpts; each section's and deep dive's `disposition`; each entry of `unresolved` without its `id` and `question`; each clarification without its `id`; and, in the container `example`, the running example of a draft that carries one, as its steps in order, each step as the claim atoms of the one block it names (the block's marking and its citation records without their `id`, sorted) or as unresolved where it names no block or more than one, with the set of section identities its `passesBy` entries name; the example's `title`, each entry's `reason` and the identity a step names are left out.
>
> Two revisions SHALL compare equal exactly when, in every container, both hold the same citations, each with the same set of markings, the same counts of uncited Unknown and judgement blocks, the same quotation atoms, and the same counted values with the same counts. Every difference SHALL be reported, container by container in code-unit order of their names; within a container, first the claim atoms by citation, then the uncited counts, then the quotations, then the figure elements, code excerpts, dispositions, unresolved entries, clarifications and the running example: a citation one revision's container holds and the other's does not, named added or removed with the markings it carries; a citation whose set of markings differs, named by each of `label`, `basis`, `judgement` and `unknown` whose set of values differs, with both sets, or, where no one member's set differs and the markings still differ, as `marking`; an uncited Unknown or judgement marking both revisions carry in a different number of blocks, as `unknown` or `judgement`; the quotation atoms one revision's container holds and the other's does not, as `quotation`; and the counted values that differ in count, as `figure`, `excerpt`, `disposition`, `unresolved`, `clarification` and `example`. So a rewording of a block's prose outside its quotations or of an unresolved question, a renamed block, citation, code excerpt or unresolved identity, a reordering of blocks within a container, a merge of two blocks of one container into one that carries both citation lists, and the split of one block into two that carry its citations between them compare equal; and a citation added, dropped or changed in its path or lines, a label, basis, judgement mark or Unknown reason changed, one of two alike uncited Unknowns or judgements removed, a quoted character changed or a quotation named to another citation, a claim or code excerpt moved to another container, and any change to a figure element, code excerpt, disposition, unresolved entry or clarification, its wording included, and a running example whose steps are reordered, name another block or name a block whose evidence or marking changed, or that passes by another section, are each reported. The ledger compares evidence and marking, never meaning: a rewording that changes what a block asserts, or bounds it by another `scope`, while keeping its citations and markings, and the removal of a cited block whose every atom another block of the same container carries, compare equal, and the fidelity review judges them. In this version no command, step or record runs the comparison: check's findings, its records, the rendered pages, `machine.json` and the brief are exactly those of version 2.66, and the provider mode is unchanged.
> #### Scenario: A change of how claims read compares equal
>
> - **WHEN** a draft passes check whose section `s1` holds Inferred blocks `p1`, citing lines 2 to 3 of the file a.c with one quotation from it, and `p2`, citing line 2 of the file b.md, and a second revision differs from it only in that `p1`'s prose outside its quotation is reworded, `p1` and `p2` swap places, `p1`'s `id` and its citation's `id` are renamed and its `quotations` names the renamed citation
> - **THEN** the comparison of the two revisions reports no difference
> - **AND** a third revision in which `p2` is merged into `p1`, one block carrying both citations and `p1`'s quotation, and a fourth in which a block citing two ranges is split into two blocks citing one each, each compare equal to the revision before the change
>
> #### Scenario: Each change to what a claim claims is reported
>
> - **WHEN** the draft of the first comparison scenario is compared with revisions that each make one change: `p2`'s citation ends at line 3; `p2` is labelled Unknown; `p2` carries the judgement mark; an Unknown block of `s1` names another reason; an execution claim of `s1` names another command; one character inside `p1`'s quotation changes; a node label of a figure changes; a code excerpt's citation ends one line later; `s1`'s disposition changes from unresolved to omitted; and an entry of `unresolved` is deleted
> - **THEN** each comparison reports at least one difference, in field `citation`, `label`, `judgement`, `unknown`, `basis`, `quotation`, `figure`, `excerpt`, `disposition` and `unresolved` respectively, the first naming the citation removed and the citation added, and the second `label` changed from `inferred` to `unknown` for `p2`'s citation
> - **AND** a revision that deletes one of two Unknown blocks of `s1` that cite nothing and give the same reason reports `unknown` removed
> - **AND** the comparison of a revision that moves `p2` to section `s2` reports its citation removed from `s1` and added to `s2`
>
> #### Scenario: The comparison reads only the two drafts
>
> - **WHEN** the claim ledgers of two revisions are compared
> - **THEN** the comparison reads no file, repository, network or model, and the same two revisions give the same differences in the same order every time
>
> #### Scenario: The ledger reads an analogy and the running example
>
> - **WHEN** a v22 draft whose section `why` holds the paragraph `e1`, citing line 1 of the file a.c, and whose section `store` holds the paragraph `e2`, citing line 2 of the file b.md, and the analogy `a1`, whose likeness `l1` is non-normative and whose limit `m1` is Inferred and cites lines 5 to 6 of the file store.c, carries `example` with the steps `["e1", "e2"]`, and is compared with revisions that each make one change: `l1` and `m1` are reworded; `a1`, `m1` and `e2` are renamed, with the steps that name them; the example's title and a `passesBy` reason are reworded; `m1`'s citation ends at line 7; `m1` carries the judgement mark; the steps are `["e2", "e1"]`; `passesBy` names a further section; and `e2`'s citation ends at line 3
> - **THEN** the first three revisions compare equal
> - **AND** the fourth reports `m1`'s citation removed from `sections/store` and the new one added, the fifth reports `judgement` changed for that citation, the sixth and the seventh each report `example` changed, and the eighth reports `example` changed as well as `e2`'s citation removed from `sections/store` and the new one added
>
> #### Scenario: Nothing runs the comparison yet
>
> - **WHEN** a local-agent run is checked and rendered from version 2.83
> - **THEN** its findings, its check records, its pages, `machine.json` and its brief are byte for byte those of version 2.66
> - **AND** the provider golden's bytes are unchanged
>

Every other new sentence is appended to or set inside an existing line and appears above as an amendment.

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Inferred] As `design.md` D7 states: the code of syzygy-5dhm.35, in the same commit, adds `claim-ledger.ts` to `packages/polaris-dossier` and re-exports it from `check.ts`. No command, step or record calls it, so against 2.66's code no finding, check record, page, `machine.json` or brief byte moves, and no provider-mode byte moves.
