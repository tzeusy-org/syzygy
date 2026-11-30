# Design — glossary terms (version 2.76)

[Inferred] This is version 2.76 of REQ-polaris-generation-034, for syzygy-ea4w.8. It is drafted on `agent/syzygy-ea4w.8` over atlas pages 2.73 (`dossier-atlas-pages`, row A-371, tag `polaris-dossier-atlas-pages-v2.73`), the newest effective REQ-034 version on main at `e8f3152b3` (#1100), and repaired after review R-GLOSSARY-SPEC-1 (Review, below). On 2026-12-01, after page views 2.74 (A-372) and decision-record harvest 2.75 (A-373) landed, it was rebuilt over 2.75 (`dossier-decision-harvest`, tag `polaris-dossier-decision-harvest-v2.75`), the newest effective version on main at `10759ec70` (#1104) (D8).

## D1. The version label, the predecessor and the numbers

- [Observed] The team lead reserved REQ-034 2.76, row A-374, draft schema v25 and brief v33 for this change; 2.74 (with schema v24 and brief v32) belongs to syzygy-3efd.41 and 2.75 to syzygy-3efd.46. A sweep on 2026-11-30 of every ref under `refs/remotes/origin` and `refs/tags` after a fetch (679 refs) for the literals `version 2.76`, `A-374`, `local-draft-v25` and `brief-v33` under `openspec/`, `.syzygy/` and `packages/` found none. The review swept 1,243 distinct trees, `refs/pull/*` among them, and found only this branch.
- [Observed] REQ-034 goes from 486 to 499 scenarios over 2.75; Polaris from 816 to 829 once adopted (re-derived over decision-record harvest 2.75 at the rebuild of 2026-12-01; over 2.73 they were 469 to 482 and 799 to 812).

## D2. The term is a member of its own; the id stays a handle

- [Inferred] Brief v20 asked the author to spell the id as the reader writes the term. That cannot work for every term: a handle holds no space, slash or literal underscore, so the renderer guesses the spelling back (underscore to space), and run-ffe579c7 shipped `u-term`. A `term` member holds the spelling itself; the id keeps its job as fragment and identity, so every link, anchor, `machine.json` identity and the name index's home stay as they are.
- [Inferred] Alternatives: make the id free text (breaks fragment identities and the identity screen); derive the term from the statement's first bold span (a guess, and a statement may bold nothing). Both rejected.
- [Inferred] A term is the item's own text, as its statement is, and never an identity, so the identity screen of version 2.57 (syzygy-3efd.95) does not read it, and every rule that withholds an understanding item's text holds for it. No screening rule is added, removed or weakened.
- [Inferred] The grammar (R-GLOSSARY-SPEC-1 note 6): 1 to 80 code points, the unit the schema checker already counts; no backtick or asterisk, so a term cannot open a code span or a bold span in the rules that read it; no Cc (C0, DEL, C1), Cf (bidi controls among them, which could reorder a `<dfn>` visually) or Zl/Zp code point; no White_Space at either end. Folding names its white-space set, Unicode White_Space.
- [Inferred] A missing `term` is reported by the schema checker at `[i].term` with "is required", as every missing member is (note 9).

## D3. One term to an entry

- [Inferred] A declared term is a bold span. The bead names `aliases[]` and bold spans; so a v25 item may list `aliases`, other spellings of the same term, and a bold span that is neither the term nor an alias is a second term and a finding. Folding (NFC, lower case, White_Space) makes "Append-Only File" the same term as `append-only file`.
- [Inferred] Both `statement` and `scope` are read (note 8): the scope renders beside the statement, so a term declared there is as visible. The statement is read first; one finding per item. A line break, which ends no span, is U+000A, U+000D, U+2028 or U+2029.
- [Inferred] A term or alias already held by an earlier entry is a finding too: two entries claiming one name would make prose links ambiguous and the Index list the name twice. A clash inside one item names that item's own id (note 7).
- [Inferred] Each is a repair finding, so a v25 draft with one does not reach review. They sit after version 2.71's premise finding and before the identity screen's findings, which stay last as version 2.57 requires.

## D4. Rendering a v25 glossary, and the linking rules stated

- [Inferred] The `<dt>` holds `<dfn>` with the term verbatim, never passed through the handle-to-display spelling (which would turn a literal underscore in `snake_case` into a space). Aliases follow in a span so a reader who meets `AOF` finds it under `append-only file`. Every alias is escaped as the term is, in every place a page writes it (B5).
- [Inferred] Ruling on B1 (team lead): the linking rules are written into the requirement as clauses, exactly as `apps/three-surface-poc/src/polaris-generation/dossier-site.ts` links today, so no byte of any render moves. The clauses name: which entries link (Inferred, rendered, not while the draft layer is Unknown); each entry's names (v25: term then aliases; earlier: the id, its hyphen-as-space and underscore-as-space spellings) and five forms per name; the earlier entry winning a shared form; matching over the escaped prose of claim blocks, outside `<code>`, quotations, headings, titles, captions, figures, tables, non-normative and withheld blocks; case-exact forms; the boundary code points before and after; left-to-right, non-overlapping, longest form first (UTF-16 length before escaping, ties by order given); the first link per entry per scope, and the scopes; a collapsed element not using up its scope's first link; the link's markup and `aria-label`. A conformance test in the code pins them.
- [Inferred] Corrected while writing the code (decided, no review round): the text first wrote an entry's fragment as `term-<id>`; the render has always written `term-glossary/<id>` (the entry's identity, `glossary/<id>`, after `term-`), so the clause and the two scenarios now say `term-glossary/<id>`, and no fragment moves. The Index likewise names a v25 entry by its term as written, never by the spelling made from a handle (`snake_case` stays `snake_case`). The understanding page's terminology group, which titled every item by its id, titles a v25 item by its term as well, so no page shows a handle as a title; the clause names it.
- [Inferred] For v25 the names are the term and aliases only, never the id: an id in prose is a handle the author wrote by accident, and linking it would reward it. The hyphen-as-space spelling is not made for v25, since the term already says how it is spelled.

## D5. Earlier drafts keep their bytes; the advisory is check's

- [Inferred] The bead says old drafts "render with the id plus an advisory". The team lead's rule is that stored drafts on older schemas keep their bytes except as the spec states. An advisory on a page would move the bytes of every stored draft's glossary. So the decision, recorded here: an earlier draft renders exactly as its predecessor (version 2.75 since the rebuild) renders it, its entries titled by the spelling made from the id, and the advisory is check's report member `glossaryAdvice` of state `termless`, or `empty` for an earlier draft with no terminology item (note 11), which reaches the author who can act on it and changes no page, record or finding. The team lead records this departure on the bead (note 14).
- [Inferred] Alternative: a sentence on the glossary page of every earlier draft. Rejected: it moves every stored draft's pages, and the reader gains nothing they can act on.
- [Inferred] The byte claim is scoped (note 12): an earlier draft's pages and `machine.json` keep every byte; its check record keeps every byte where it carries neither new member, and otherwise differs by the `field-version` findings alone.

## D6. Rule `glossary-coverage` version 1

- [Inferred] The bead asks for code-formatted tokens and multi-word capitalised phrases used three or more times across pages with no entry, minus a stoplist, and a floor of two entries per content page, all advisory. The rule reads every `text` member of the introduction, sections, deep dives and task routes, with each quotation taken out by the lead-in rule check already uses for a block's quotations (`leadInQuotations`), so only the author's own words are read (B2). A lead-in whose quote never closes takes out the rest up to the next lead-in, so no repository text slips in through a malformed quotation. The pieces between quotations are read apart, so no name runs across one.
- [Inferred] Ruling on B2 and note 16 (team lead): with quotations out, no repository text reaches the member, so `agent-texts.test.ts` classes `glossaryAdvice` `own`, the class for "the draft the session wrote", and the brief's quoted-data sentence need not name it.
- [Inferred] A code name is identifier-shaped (2 to 40 code points, letter or underscore first), so paths, file names and commands in backticks are not candidates. Code spans are read as the render's `prose` reads them, one or more code points between backticks, so an empty pair is no span and a double-backtick pair reads as the render reads it (note 10c).
- [Inferred] A capitalised name is 2 to 4 capitalised words joined by single spaces. Note 10a, decided: a run's first word is dropped where it begins a sentence (start of a piece, or after `.`, `!`, `?` or `:`), and leading stop words are dropped after it. So "Running Fidelity Review" at a sentence start counts as "Fidelity Review", and a name met only at sentence starts is under-counted, never invented. The stop words are listed in the spec; a change to them is a new rule version.
- [Inferred] Names are counted as exact strings (note 10b); only the defined test folds. So `derive_rules` and `Derive_Rules` are two names, each needing three uses.
- [Inferred] Order (B3): every undefined name is screened first; a match or an undecided screen is withheld and counted; the rest are ordered and cut at 20, the remainder counted. The three parts partition the undefined names. Screening is fail-closed (SEC-5).
- [Inferred] Unknown (B4): a computation that throws gives `state: "unknown"` with the one reason `computation-failed`; the member is absent only where the draft does not parse. So absence never stands in for a failure (VIS-2).
- [Inferred] Content pages are counted from the draft (1 + Poles + deep dives), not the render, since check does not render. A Pole whose sections are only the why section takes no page of its own, so the floor can overstate by one Pole's two entries; it is advice.

## D7. Brief v33

- [Inferred] Brief v33 is brief v31 with its version line, schema line and the v20 terminology paragraph replaced by one asking for `term`, `aliases`, one term to an entry, no bold (note 15: bold shows as literal asterisks, and check reads it as a declared term) and the coverage the advice measures. Brief v32 belongs to syzygy-3efd.41 and is not on main; brief v33 is rebuilt as brief v32 changed in the same three places (D8).

## D8. Composition, landing order and bytes

- [Inferred] The text is built by an anchored script (`docs/evidence/syzygy-ea4w-8/glossary_terms_build_spec.py`). Drafted and reviewed over 2.73, with its anchor the first words of the brief v31 paragraph of version 2.67; rebuilt on 2026-12-01 over decision-record harvest 2.75, with its anchor the first words of the brief v32 paragraph of version 2.74, the place the brief v31 paragraph held, one version on.
- [Observed] The rebuild moves thirteen phrases one version on, each naming the predecessor's schema (v23 to v24), brief (v31 to v32), version (2.73 and 2.71 to 2.75) or last `field-version` findings (version 2.67's state kind to version 2.74's `question`, `pageType` and `viewOmitted`), and no other byte: `glossary_terms_rebuild_proof_over_2_75.py` derives it from git objects, with two refused negative controls. The checker wiring is replayed from 2.75's (`glossary_terms_wire_over_2_75.py`). In the code, schema v25 is v24's check schema with `term` and `aliases`, `hasPageViewForm` and `hasStateForm` accept v25, and brief v33 is v32 with its three lines changed.
- [Inferred] Landing order (team lead ruling on note 13): 2.74, then 2.75, then 2.76. This change's code never lands before 2.74. So before any v25 draft can be stored, the text is rebuilt over 2.74 and 2.75: v25 becomes "a schema-v24 draft plus `term` and `aliases`" and brief v33 "brief v32 changed in three places", with a script-derived proof that the rebuild moves no sentence this version adds beyond those names. No stored v25 draft ever means "v23 plus term".
- [Inferred] Bytes: only a v25 draft's pages, `machine.json`, findings and check record differ from what version 2.75 gives the same draft written in an earlier schema. An earlier draft keeps its page and `machine.json` bytes (D5), and its check report gains `glossaryAdvice`. The provider golden does not move.

## Review

R-GLOSSARY-SPEC-1, a fresh-context review of `8ff27c756`, verdict REVISE, five blocking findings and eleven notes. The raw is retained verbatim at `docs/reviews/syzygy-ea4w-8/R-GLOSSARY-SPEC-1-RAW.md`. Rulings are the team lead's agent decisions; each is repaired in the spec (`glossary_terms_build_spec.py`) at the commit after the review.

| Finding | Disposition |
|---|---|
| B1 linking by citation | Repaired: the rules stated as clauses exactly as the code links today (D4); a scenario with a prefix pair and a punctuated term; a conformance test in the code |
| B2 quotations read | Repaired: quotations taken out by the lead-in rule (D6); class `own`; a scenario |
| B3 cap and withholding order | Repaired: withhold first, then cap; three-way partition; a scenario with 22 names |
| B4 silent failure | Repaired: `state: "unknown"`, reason `computation-failed`; absent only for an unparsed draft; a scenario |
| B5 aliases unescaped | Repaired: every alias escaped as the term, in every place; a scenario with `<` and `&` |
| N6 grammar | Repaired: code points; Cc, Cf, Zl, Zp refused; White_Space named (D2) |
| N7 own-item clash | Repaired: `<entry>` is the item's own id; scenario extended |
| N8 scope, line breaks | Repaired: scope read after statement; line breaks enumerated (D3) |
| N9 missing-term path | Repaired: `[i].term`, detail `is required`, in rule and scenario |
| N10 capitalised names | Repaired: sentence-initial word dropped (D6); exact counting; spans as the render reads them |
| N11 empty earlier draft | Repaired: state `empty` |
| N12 byte claim | Repaired: scoped to page and `machine.json` bytes, record bytes where neither member is carried (D5) |
| N13 v25 redefinition | Repaired: landing order 2.74, 2.75, 2.76; code never before 2.74 (D8) |
| N14 bead acceptance | The team lead records the D5 departure on the bead |
| N15 bold | Repaired: brief v33 says not to write bold and why; residual corrected |
| N16 class | Repaired: `own` (D6) |

## Code review

REA8-CODE, a fresh-context review of the code at `985c0ebcf`, verdict REVISE, two blocking findings and eight notes. The raw is retained verbatim at `docs/reviews/syzygy-ea4w-8/REA8-CODE-REVIEW-RAW.md`. Rulings are the team lead's agent decisions.

| Finding | Disposition |
|---|---|
| B1 secret term or alias rendered | Repaired: render screens `term` and each alias as it screens a statement, failing closed on a throw; a matched item gives no glossary entry, Index name or link form, and the understanding page titles it with the withheld text. Check is unchanged (it screens no statement either). The clause and the escape scenario state it; tests with the secret as term and as alias assert no output holds it |
| B2 longest form untested | Repaired: a true prefix pair (`append-only` before `append-only file`) in the scenario and a test, killing the length-sort mutant. Two forms of equal length that both match at one position are one string, held by its first entry, so the order among equal lengths changes no link; no tie test can observe it |
| N3 entity-like term | Stated: a form holding `&lt;`, `&gt;`, `&quot;` or `&#39;` as written never links (it fails safe as text); a test pins it |
| N4 landing order | Held: 2.74 (#1101), then 2.75, then a rebuild over 2.75 before A-374 binds |
| N5 scanner re-implemented | Repaired: `ownPieces` takes check's own scanner's ranges (`leadInQuotedRanges`, beside `leadInQuotations` in `quote-locate.ts`); a test ties the two |
| N6 missing tests | Repaired: a check-level Unknown advice with findings, outcome and record unchanged; the provider stages' closed schemas carry neither member, at their versions; a Pole counted in `contentPages` |
| N7 Index escape | Repaired: the Index's escaped term asserted, and in the scenario |
| N8 unknown version | Stated: a draft naming a schema version Syzygy does not know takes the earlier-schema states (`termless` or `empty`) |
| N9 detail form | Repaired: the clause says each value is written as a JSON string |
| N10 Index block matching | Repaired and stated: the Index finds a v25 entry in a block by its term or an alias, never a hyphen-as-space spelling; an earlier entry as before. Only v25 output moves |

## Residuals

- [Inferred] A statement or scope that writes bold anyway shows its asterisks, since prose renders no bold; brief v33 tells authors not to write it. Rendering bold is out of scope.
- [Inferred] The advice is heuristic: a frequent capitalised name may be a product name a reader knows, a term used twice is never advised, and a name met only at the start of sentences is under-counted.
- [Inferred] A stored draft is never migrated, so a glossary from schema v23 or earlier keeps any handle-shaped title (`u-term`) until it is re-authored in v25.
