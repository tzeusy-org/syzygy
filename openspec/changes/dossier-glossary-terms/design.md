# Design — glossary terms (version 2.76)

[Inferred] This is version 2.76 of REQ-polaris-generation-034, for syzygy-ea4w.8. It is drafted on `agent/syzygy-ea4w.8` over atlas pages 2.73 (`dossier-atlas-pages`, row A-371, tag `polaris-dossier-atlas-pages-v2.73`), the newest effective REQ-034 version on main at `e8f3152b3` (#1100).

## D1. The version label, the predecessor and the numbers

- [Observed] The team lead reserved REQ-034 2.76, row A-374, draft schema v25 and brief v33 for this change; 2.74 (with schema v24 and brief v32) belongs to syzygy-3efd.41 and 2.75 to syzygy-3efd.46. A sweep on 2026-11-30 of every ref under `refs/remotes/origin` and `refs/tags` after a fetch (679 refs) for the literals `version 2.76`, `A-374`, `local-draft-v25` and `brief-v33` under `openspec/`, `.syzygy/` and `packages/` found none.
- [Observed] REQ-034 goes from 469 to 477 scenarios over 2.73; Polaris from 799 to 807 once adopted over 2.73. Both figures move when the change is rebuilt over 2.74 and 2.75 (D8).

## D2. The term is a member of its own; the id stays a handle

- [Inferred] Brief v20 asked the author to spell the id as the reader writes the term. That cannot work for every term: a handle holds no space, slash or literal underscore, so the renderer guesses the spelling back (underscore to space), and run-ffe579c7 shipped `u-term`. A `term` member holds the spelling itself; the id keeps its job as fragment and identity, so every link, anchor, `machine.json` identity and the name index's home stay as they are.
- [Inferred] Alternatives: make the id free text (breaks fragment identities and the identity screen); derive the term from the statement's first bold span (a guess, and a statement may bold nothing). Both rejected.
- [Inferred] A term is the item's own text, as its statement is, and never an identity, so the identity screen (syzygy-3efd.95) does not read it, and every rule that withholds an understanding item's text holds for it. No screening rule is added, removed or weakened.
- [Inferred] The term forbids backticks and asterisks so it cannot open a code span or a bold span in the prose rules that read it, and line breaks and control characters so it renders as one line.

## D3. One term to an entry

- [Inferred] A declared term is a bold span in the statement. The bead names `aliases[]` and bold spans; so a v25 item may list `aliases`, other spellings of the same term, and a bold span that is neither the term nor an alias is a second term and a finding. Folding (NFC, lower case, white space) makes "Append-Only File" the same term as `append-only file`.
- [Inferred] A term or alias already held by an earlier entry is a finding too: two entries claiming one name would make prose links ambiguous and the Index list the name twice.
- [Inferred] Each is a repair finding, so a v25 draft with one does not reach review. They sit after version 2.71's premise finding and before the identity screen's findings, which stay last as syzygy-3efd.95 requires.

## D4. Rendering a v25 glossary

- [Inferred] The `<dt>` holds `<dfn>` with the term verbatim, never passed through the handle-to-display spelling (which would turn a literal underscore in `snake_case` into a space). Aliases follow in a span so a reader who meets `AOF` finds it under `append-only file`.
- [Inferred] Prose links use the five forms syzygy-pdja.1 builds from a name, applied to the term and each alias, and never to the id: an id in prose is a handle the author wrote by accident, and linking it would reward it. The hyphen-as-space form is dropped for v25, since the term already says how it is spelled.

## D5. Earlier drafts keep their bytes; the advisory is check's

- [Inferred] The bead says old drafts "render with the id plus an advisory". The team lead's rule is that stored drafts on older schemas keep their bytes except as the spec states. An advisory on a page would move the bytes of every stored draft's glossary. So the decision, recorded here: an earlier draft renders exactly as version 2.73 renders it, its entries titled by the spelling made from the id, and the advisory is check's report member `glossaryAdvice` of state `termless`, which reaches the author who can act on it and changes no page, record or finding.
- [Inferred] Alternative: a sentence on the glossary page of every earlier draft. Rejected: it moves every stored draft's pages, and the reader gains nothing they can act on.

## D6. Rule `glossary-coverage` version 1

- [Inferred] The bead asks for code-formatted tokens and multi-word capitalised phrases used three or more times across pages with no entry, minus a stoplist, and a floor of two entries per content page, all advisory. The rule reads every `text` member of the introduction, sections, deep dives and task routes: the argument's own prose, as the Index reads blocks. It reads no quotation (repository text, not the author's names), figure or understanding item.
- [Inferred] A code name is identifier-shaped (2 to 40 characters, letter or underscore first) so paths, file names and commands in backticks are not candidates. A capitalised name is 2 to 4 capitalised words joined by single spaces, after dropping leading stop words, so a sentence's first word ("The Fidelity Review") does not make a new candidate. The stop words are listed in the spec; a change to them is a new rule version.
- [Inferred] Content pages are counted from the draft (1 + Poles + deep dives), not the render, since check does not render. A Pole whose sections are only the why section takes no page of its own, so the floor can overstate by one Pole's two entries; it is advice.
- [Inferred] A listed name is the author's own text, but it may still hold a secret the author pasted in backticks. Each is screened by the run's secret detectors and withheld, counted, where one matches or screening cannot decide (SEC-5, fail closed). The member is never written into the check record or any page.

## D7. Brief v33

- [Inferred] Brief v33 is brief v31 with its version line, schema line and the v20 terminology paragraph replaced by one asking for `term`, `aliases`, one term to an entry and the coverage the advice measures. Brief v32 belongs to syzygy-3efd.41 and is not on main; when it lands, brief v33 is rebuilt as brief v32 changed in the same three places (D8).

## D8. Composition and bytes

- [Inferred] The text is built over 2.73 by an anchored script (`docs/evidence/syzygy-ea4w-8/glossary_terms_build_spec.py`). Its one anchor is the first words of the brief v31 paragraph of version 2.67. When 2.74 and 2.75 land, it is rebuilt over them by the build script's predecessor constants and the words "schema-v23" and "brief v31", which become schema v24 and brief v32 if 2.74 adopts them, with a script-derived proof that the rebuild moves no sentence this version adds beyond those names.
- [Inferred] Until then schema v25 is a v23 draft plus the two members, and v24 is not yet a schema: the code accepts v25 with no v24 between, and gains v24 from syzygy-3efd.41 at the rebuild.
- [Inferred] Bytes: only a v25 draft's pages, `machine.json`, findings and check record differ from what version 2.73 gives a v23 draft. An earlier draft keeps every byte, but takes the `field-version` findings where it carries the new members and gains the report member. The provider golden does not move.

## Residuals

- [Inferred] A bold span in a statement renders as literal asterisks, since prose renders no bold; the brief says bold declares a term, so authors who follow it write asterisks a reader sees. Rendering bold is out of scope.
- [Inferred] The advice is heuristic: a frequent capitalised name may be a product name a reader knows, and a term used twice is never advised.
- [Inferred] A stored draft is never migrated, so a glossary from schema v23 or earlier keeps any handle-shaped title (`u-term`) until it is re-authored in v25.
