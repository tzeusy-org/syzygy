# Design — claim-ledger equality (version 2.83)

[Inferred] This is version 2.83 of REQ-polaris-generation-034, for syzygy-5dhm.35 (pursuit 2026-11-21b, R6 slice 1). It is drafted on `agent/syzygy-5dhm.35` over main's newest REQ-034, salience ranking 2.80 (first over reading depth 2.65; rebuilt when 2.80 landed first), and its code lands in the same commit.

## D1. The version label, the predecessor and the numbers

- [Observed] The lane that dispatched this bead holds the block 2.80 to 2.89 and has given 2.80 to 2.82 to syzygy-5dhm.77, .57 and .66; this change takes 2.83 and tag `polaris-dossier-claim-ledger-equality-v2.83`.
- [Observed] On 2026-11-29 a sweep of every origin ref's `AGENT-ADOPTIONS.md` found A-358 as the highest row on main and A-359 on `agent/syzygy-3efd.54-spec` (running example 2.66), so this change first took A-360. The salience ranking 2.80 (syzygy-5dhm.77, #1080) then landed as A-360; a second sweep of main and every origin ref found no A-361, so this change takes A-361.
- [Observed] Main's newest REQ-034 is the salience ranking 2.80 (row A-360, `dossier-salience`), itself over reading depth 2.65; this version is rebuilt over it by the same anchored script, its two paragraphs still after the earlier-schemas paragraph and its scenarios last. It names no draft schema or brief: the comparison is a function of check, not a draft member.
- [Observed] REQ-034 goes from 399 to 403 scenarios, and Polaris from 723 to 727, as `scripts/count_polaris_effective_scenarios.py` counts once the row lands.

## D2. One block reader

- [Inferred] The ledger reads the claim blocks through `collectBlocks` in `check-derive.ts`, the reader every other check rule uses, so the two cannot disagree on what a claim block is: the introduction, a declared hero omission, section and deep-dive paragraphs with their children and the claims inside rich elements, subsection answers and paragraphs, task-route steps and understanding items.
- [Inferred] Quotations are paired with `quotations` exactly as the quotation rule pairs them: `leadInQuotations` over the block's text, keeping every span but a lead-in with no quote after it, the n-th span naming the n-th entry. A lead-in left unclosed is kept by its place, so closing or opening one is a difference.

## D3. Containers and atoms

- [Inferred] A container is the unit inside which order, merging and splitting are free: each section and each deep dive by `id` (a subsection's blocks are its section's, so a block may move between subsections), each task route by `id`, each understanding item by its name, and every other member of the draft by its own name (the introduction, the hero, `diagrams`, `unresolved`, `clarifications`). Moving a claim or a code excerpt between containers is reported, because a section is where a reader looks for it. A section, deep dive or route with no `id` is keyed `#<index>`; check refuses such a draft, so the fallback only keeps the function total.
- [Inferred] A claim atom is a citation with the marking of the block that carries it. The citation is its record without `id`: `id` is a handle the editor may rename, and a merge or split re-homes citations under new handles. A block with no citation gives one atom with no citation, so an uncited Unknown or judgement keeps its marking.
- [Inferred] The marking is the label, the basis with the sorted `executionIds`, the judgement mark and the Unknown reason. Within a container each citation holds the set of markings its blocks give it, so two blocks that cite the same range with the same marking merge to one atom, and a merge or split moves nothing.
- [Inferred] An uncited Unknown or judgement is also counted per marking, since its text is the whole claim and each names its own gap or opinion: deleting one of two alike is reported (review finding 2). The price is that merging two such blocks into one is reported too; a cited merge is unaffected.
- [Inferred] Everything else that carries evidence or an Unknown is counted whole in the container it stands in, with every citation record's `id` left out (review findings 1 and 5): every record carrying `epistemic` and every figure of `diagrams` (figure), the hero's `figure` (figure), every element of kind `code` without `id` and `language` (excerpt), each section's and deep dive's `disposition`, each `unresolved` entry without `id` and `question`, and each clarification without `id`. A figure's text is part of the figure: rewording a diagram title or node label is reported, unlike a block's prose, because a figure has no separate prose and no quotation pairing to fence it. A disposition's or unresolved entry's `reason` is compared word for word for the same reason; an unresolved entry's `question` is its wording and is left out.

## D4. What the comparison reports

- [Inferred] Differences come in a stable order so a later check outcome can render them and a test can pin them: containers in code-unit order of their names; within one, the claim atoms by citation (the uncited first), then the uncited counts, then the quotations, then the counted fields in the order figure, excerpt, disposition, unresolved, clarification (review finding 6).
- [Inferred] A citation present on one side only is `citation` added or removed; a citation whose markings differ is named by each member whose set of values differs (`label`, `basis`, `judgement`, `unknown`), and as `marking` where two blocks trade a member so that no one member's set differs. An uncited marking both sides carry in a different number of blocks is `unknown` or `judgement`. Quotation atoms that differ are one `quotation` difference per container; counted values that differ in count are one difference per field per container.
- [Inferred] A changed path or line range is reported as one citation removed and one added: the citation is the evidence, and there is no identity that survives a change to it.

## D5. What it cannot see, and what runs it

- [Inferred] The ledger compares evidence and marking, never meaning. A rewording that changes what a block asserts while keeping its citations and markings compares equal, and so does a reworded understanding `scope`, which bounds a claim (review finding 7); so does the removal of a cited block whose every atom another block of the same container carries. These are the fidelity review's question, and the move bead names the first.
- [Inferred] An unclosed quotation is kept by its place only; check refuses one, so the slice that makes the comparison a check outcome requires the second revision to pass check as well as compare equal.
- [Inferred] `worthKnowing` and the other members that carry no citation, label or Unknown are left out.
- [Inferred] No command, step or record runs the comparison in this version. The bead's design makes a specification necessary only when the comparison becomes a check outcome (slice 4); this version states the function now so slice 4 amends a stated rule rather than introducing one.

## D6. Scenarios

- [Inferred] Four scenarios: a change of how claims read (rewording, renamed identities, swap, merge, split) compares equal; each field's single change is reported in its own field, including a disposition, a deleted unresolved question and one of two alike uncited Unknowns, and a moved claim as removed and added; the comparison reads only the two drafts and is deterministic; and nothing runs it yet, so every output byte is 2.80's and the provider golden is unchanged.

## D7. Composition, bytes and code

- [Observed] `docs/evidence/syzygy-5dhm-35/claim_ledger_build_spec.py` builds the spec from 2.80's bytes by anchored insertion; `claim_ledger_delta.py` writes `SEMANTIC-DELTA.md` from both. Every predecessor line is carried byte for byte.
- [Observed] The code is `packages/polaris-dossier/src/claim-ledger.ts`, re-exported from `check.ts` (`claimLedger`, `compareClaimLedgers`, `claimLedgerDifferences`), with `claim-ledger.test.ts`. No other module imports it, so no finding, record, page, `machine.json` or brief byte moves, and `dossier-render-provider-golden.test.ts` is unchanged.

## Review

[Observed] One fresh-context review, `R-CLEQ-SPEC-1` (raw byte-identical at `docs/reviews/syzygy-5dhm-35/R-CLEQ-SPEC-1-RAW.md`), read the package at `f685d14a0` (spec sha256 `abbc58c2876fe656d342cf92f66e1883bbce4effc6a0209928b4107136121edf`) and recorded `REVISE` (raw line 2): one blocking finding (1) and six notes (2 to 7); its section 8 records what it found correct. Each is repaired or answered below; the repaired spec is the one the adoption row binds, and no confirmation round is run (one non-gating review under D10).

| # | Kind | Finding | Disposition |
|---|---|---|---|
| 1 | Blocking | Section and deep-dive dispositions, `unresolved` entries and clarification evidence carry citations or Unknowns and were outside the ledger, so deleting an open question compared equal | Repaired: each is counted whole in its container, with citation ids left out; tests for a disposition's kind and citation, an unresolved entry deleted, its citation changed and its question reworded, and a clarification's evidence (D3) |
| 2 | Note | Uncited Unknowns and judgements lost their count, so deleting one of two alike compared equal | Repaired: uncited Unknown and judgement blocks are counted per marking, reported as `unknown` or `judgement`; merging two such blocks is now reported, stated as the trade (D3); two tests |
| 3 | Note | Container keys, the quotation filter, the unclosed form, the hero figure and the excerpt's `id` and `language` exclusion were unpinned; figure and excerpt tests asserted only the field | Repaired: tests for the hero omission and hero figure containers, task routes and understanding items by key, a bare lead-in, an unclosed quotation, the excerpt and figure id exclusions, and literal excerpt and figure values; the mutants are rerun after the repair (`docs/evidence/syzygy-5dhm-35/`) |
| 4 | Note | Code excerpts were counted over the draft, so moving one between sections compared equal | Repaired: every counted value is keyed by the container it stands in; a test moves an excerpt (D3) |
| 5 | Note | Citation ids inside figure elements and excerpts were kept, so renaming one was reported; figure wording is reported unlike block prose | Repaired: citation ids are left out everywhere; figure wording stays compared, and the spec and D3 say so |
| 6 | Note | The stated order was not the produced order; the `#<index>` fallback was undocumented | Repaired: the spec and D4 state the produced order, and a test pins it; D3 states the fallback |
| 7 | Note | An unclosed quotation is keyed by place only; an understanding `scope` rewording compares equal | Answered: both stated in D5 and the spec's meaning sentence; slice 4 must require the revision to pass check |
