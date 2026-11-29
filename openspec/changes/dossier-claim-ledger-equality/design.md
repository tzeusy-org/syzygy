# Design — claim-ledger equality (version 2.83)

[Inferred] This is version 2.83 of REQ-polaris-generation-034, for syzygy-5dhm.35 (pursuit 2026-11-21b, R6 slice 1). It is drafted on `agent/syzygy-5dhm.35` over main's newest REQ-034, reading depth 2.65, and its code lands in the same commit.

## D1. The version label, the predecessor and the numbers

- [Observed] The lane that dispatched this bead holds the block 2.80 to 2.89 and has given 2.80 to 2.82 to syzygy-5dhm.77, .57 and .66; this change takes 2.83 and tag `polaris-dossier-claim-ledger-equality-v2.83`.
- [Observed] On 2026-11-29 a sweep of every origin ref's `AGENT-ADOPTIONS.md` found A-358 as the highest row on main and A-359 on `agent/syzygy-3efd.54-spec` (running example 2.66); this change takes A-360.
- [Observed] Main's newest REQ-034 is reading depth 2.65 (row A-358, `dossier-reading-depth`); this version is built over it. It names no draft schema or brief: the comparison is a function of check, not a draft member.
- [Observed] REQ-034 goes from 392 to 396 scenarios, and Polaris from 716 to 720, as `scripts/count_polaris_effective_scenarios.py` counts once the row lands.

## D2. One block reader

- [Inferred] The ledger reads the claim blocks through `collectBlocks` in `check-derive.ts`, the reader every other check rule uses, so the two cannot disagree on what a claim block is: the introduction, a declared hero omission, section and deep-dive paragraphs with their children and the claims inside rich elements, subsection answers and paragraphs, task-route steps and understanding items.
- [Inferred] Quotations are paired with `quotations` exactly as the quotation rule pairs them: `leadInQuotations` over the block's text, keeping every span but a lead-in with no quote after it, the n-th span naming the n-th entry. A lead-in left unclosed is kept by its place, so closing or opening one is a difference.

## D3. Containers and atoms

- [Inferred] A container is the unit inside which order, merging and splitting are free: the introduction, the hero omission, each section and each deep dive by `id` (a subsection's blocks are its section's, so a block may move between subsections), each task route by `id`, and each understanding item by its name. Moving a claim between containers is reported, because a section is where a reader looks for it.
- [Inferred] A claim atom is a citation with the marking of the block that carries it. The citation is its record without `id`: `id` is a handle the editor may rename, and a merge or split re-homes citations under new handles. A block with no citation gives one atom with no citation, so an uncited Unknown or judgement keeps its marking.
- [Inferred] The marking is the label, the basis with the sorted `executionIds`, the judgement mark and the Unknown reason. Within a container each citation holds the set of markings its blocks give it, so two blocks that cite the same range with the same marking merge to one atom, and a merge or split moves nothing.
- [Inferred] Figure elements are every record carrying `epistemic` wherever it stands, every figure of `diagrams` whole, and the hero's `figure`; code excerpts are every element of kind `code` without its `id` and `language`. They are counted over the draft, not per container: a figure's home is a member of the figure, so moving one is already a change to it.

## D4. What the comparison reports

- [Inferred] Differences come in a stable order (container, citation, field) so a later check outcome can render them and a test can pin them. A citation present on one side only is `citation` added or removed; a citation whose markings differ is named by each member whose set of values differs (`label`, `basis`, `judgement`, `unknown`), and as `marking` where two blocks trade a member so that no one member's set differs. Quotation atoms that differ are one `quotation` difference per container; figure elements and code excerpts that differ in count are one `figure` and one `excerpt` difference for the draft.
- [Inferred] A changed path or line range is reported as one citation removed and one added: the citation is the evidence, and there is no identity that survives a change to it.

## D5. What it cannot see, and what runs it

- [Inferred] The ledger compares evidence and marking, never meaning. A rewording that changes what a block asserts while keeping its citations and markings compares equal; so does the removal of a block whose every atom another block of the same container carries. Both are the fidelity review's question, and the move bead names the first.
- [Inferred] `worthKnowing` and other presentation members carry no evidence and are left out.
- [Inferred] No command, step or record runs the comparison in this version. The bead's design makes a specification necessary only when the comparison becomes a check outcome (slice 4); this version states the function now so slice 4 amends a stated rule rather than introducing one.

## D6. Scenarios

- [Inferred] Four scenarios: a change of how claims read (rewording, renamed identities, swap, merge, split) compares equal; each field's single change is reported in its own field, and a moved claim as removed and added; the comparison reads only the two drafts and is deterministic; and nothing runs it yet, so every output byte is 2.65's and the provider golden is unchanged.

## D7. Composition, bytes and code

- [Observed] `docs/evidence/syzygy-5dhm-35/claim_ledger_build_spec.py` builds the spec from 2.65's bytes by anchored insertion; `claim_ledger_delta.py` writes `SEMANTIC-DELTA.md` from both. Every predecessor line is carried byte for byte.
- [Observed] The code is `packages/polaris-dossier/src/claim-ledger.ts`, re-exported from `check.ts` (`claimLedger`, `compareClaimLedgers`, `claimLedgerDifferences`), with `claim-ledger.test.ts`. No other module imports it, so no finding, record, page, `machine.json` or brief byte moves, and `dossier-render-provider-golden.test.ts` is unchanged.

## Review

[Unknown] Pending: one fresh-context review, raw to be retained under `docs/reviews/syzygy-5dhm-35/`.
